import "server-only";

import { statSync } from "node:fs";
import Database from "better-sqlite3";
import type { PrismaClient } from "@/generated/prisma/client";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";
import type { ResolvedLlmConfig } from "@/lib/llm-config";
import type {
  SlackChannelListEntry,
  SqliteQuery,
} from "@/lib/slackdump-mentoring-export";
import { summarizeWeeklySlackChannel } from "@/lib/weekly-slack-summary-analysis";
import type {
  WeeklySlackSummaryChannelResult,
  WeeklySlackSummaryRunReport,
} from "@/lib/weekly-slack-summary-types";
import {
  archiveOneWeeklySlackSummaryChannel,
  defaultWeeklySlackSummaryArchiveDir,
  listOrderedWeeklySlackSummaryChannelsFromSlack,
  resolveWeeklySlackChannelInArchive,
  resolveWeeklySlackChannelsInArchive,
  resolveWeeklySlackSummarySqlitePath,
  type ResolvedWeeklySlackChannel,
} from "@/lib/weekly-slack-summary-slackdump";
import { WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES } from "@/lib/weekly-slack-summary-channels";
import {
  filterMessagesInWindow,
  formatWeeklySlackTranscript,
  loadSlackUserDisplayNames,
  queryChannelMaxTs,
  queryChannelMessagesWithText,
} from "@/lib/weekly-slack-summary-messages";
import type { WeeklySlackSummaryStreamEvent } from "@/lib/weekly-slack-summary-stream";

const WINDOW_DAYS = 7;
const MS_PER_DAY = 86400000;

export type RunWeeklySlackSummaryOptions = {
  fetchFromSlack?: boolean;
  sqlitePath?: string;
  additionalContext?: string;
  /** Override end of window (default: latest message in archive or now). */
  windowEnd?: Date;
  /** Emits progress for streaming API responses. */
  onEvent?: (event: WeeklySlackSummaryStreamEvent) => void;
};

async function yieldToEventLoop(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

function computeGlobalWindow(
  db: SqliteQuery,
  channels: ResolvedWeeklySlackChannel[],
  windowEndOverride?: Date,
): { start: Date; end: Date } {
  let latestArchiveTs = 0;
  for (const ch of channels) {
    latestArchiveTs = Math.max(latestArchiveTs, queryChannelMaxTs(db, ch.channelId));
  }
  const end =
    windowEndOverride ??
    (latestArchiveTs > 0 ? new Date(latestArchiveTs * 1000) : new Date());
  const start = new Date(end.getTime() - WINDOW_DAYS * MS_PER_DAY);
  return { start, end };
}

function computeChannelWindow(
  db: SqliteQuery,
  channelId: string,
  windowEndOverride?: Date,
): { start: Date; end: Date } {
  const maxTs = queryChannelMaxTs(db, channelId);
  const end =
    windowEndOverride ?? (maxTs > 0 ? new Date(maxTs * 1000) : new Date());
  const start = new Date(end.getTime() - WINDOW_DAYS * MS_PER_DAY);
  return { start, end };
}

function extendReportWindow(
  reportWindow: { start: Date; end: Date } | null,
  windowStart: Date,
  windowEnd: Date,
): { start: Date; end: Date } {
  if (!reportWindow) {
    return { start: windowStart, end: windowEnd };
  }
  return {
    start: new Date(Math.min(reportWindow.start.getTime(), windowStart.getTime())),
    end: new Date(Math.max(reportWindow.end.getTime(), windowEnd.getTime())),
  };
}

async function summarizeWeeklyChannelInDb(
  db: SqliteQuery,
  ch: ResolvedWeeklySlackChannel,
  options: {
    windowStart: Date;
    windowEnd: Date;
    userLabels: Map<string, string>;
    additionalContext?: string;
    llmConfig: ResolvedLlmConfig;
  },
): Promise<WeeklySlackSummaryChannelResult> {
  const sinceSec = options.windowStart.getTime() / 1000;
  const untilSec = options.windowEnd.getTime() / 1000;

  const allMessages = queryChannelMessagesWithText(db, ch.channelId);
  const inWindow = filterMessagesInWindow(allMessages, sinceSec, untilSec);
  const authors = new Set(inWindow.map((m) => m.userId));
  const { transcript, truncated, includedCount } = formatWeeklySlackTranscript(
    inWindow,
    options.userLabels,
  );

  const summaryMarkdown = await summarizeWeeklySlackChannel({
    channelName: ch.channelName,
    windowStartIso: options.windowStart.toISOString(),
    windowEndIso: options.windowEnd.toISOString(),
    messageCount: inWindow.length,
    uniqueAuthors: authors.size,
    transcript,
    transcriptTruncated: truncated,
    additionalContext: options?.additionalContext,
    llmConfig: options.llmConfig,
  });

  return {
    channelName: ch.channelName,
    channelId: ch.channelId,
    messageCountInWindow: inWindow.length,
    uniqueAuthors: authors.size,
    transcriptIncluded: includedCount,
    transcriptTruncated: truncated,
    summaryMarkdown,
  };
}

export async function runWeeklySlackSummary(
  prisma: PrismaClient,
  options?: RunWeeklySlackSummaryOptions,
): Promise<WeeklySlackSummaryRunReport> {
  const emit = options?.onEvent;
  const channelCount = WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES.length;
  const fetchedFromSlack = Boolean(options?.fetchFromSlack);
  const stepsPerChannel = fetchedFromSlack ? 2 : 1;
  const totalSteps = channelCount * stepsPerChannel;
  let completedSteps = 0;

  const reportProgress = (label: string, channelName?: string) => {
    emit?.({
      type: "progress",
      completed: completedSteps,
      total: totalSteps,
      label,
      channelName,
    });
  };

  emit?.({
    type: "start",
    total: totalSteps,
    channelCount,
    fetchingFromSlack: fetchedFromSlack,
  });

  const cfg = await resolveLlmConfig(prisma);
  assertLlmConfigured(cfg);

  let sqlitePath = options?.sqlitePath?.trim() ?? "";
  const archiveDir = defaultWeeklySlackSummaryArchiveDir();

  const slackChannelsForFetch = fetchedFromSlack
    ? listOrderedWeeklySlackSummaryChannelsFromSlack()
    : null;

  if (!fetchedFromSlack && !sqlitePath) {
    sqlitePath = resolveWeeklySlackSummarySqlitePath();
  }

  const channelResults: WeeklySlackSummaryRunReport["channels"] = [];
  let reportWindow: { start: Date; end: Date } | null = null;

  const db = fetchedFromSlack ? null : new Database(sqlitePath, { readonly: true });
  let resolvedChannels: ResolvedWeeklySlackChannel[] | null = null;
  let userLabels: Map<string, string> | null = null;

  if (db) {
    resolvedChannels = resolveWeeklySlackChannelsInArchive(sqlitePath);
    userLabels = loadSlackUserDisplayNames(db);
    reportWindow = computeGlobalWindow(db, resolvedChannels, options?.windowEnd);
  }

  try {
    for (let i = 0; i < channelCount; i++) {
      const channelName = WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES[i]!;
      let resolved: ResolvedWeeklySlackChannel;
      let windowStart: Date;
      let windowEnd: Date;
      let workDb = db;

      if (fetchedFromSlack) {
        const slackCh = slackChannelsForFetch![i] as SlackChannelListEntry;
        reportProgress(
          `Archiving #${slackCh.name} (${i + 1}/${channelCount})…`,
          channelName,
        );
        await yieldToEventLoop();
        sqlitePath = await archiveOneWeeklySlackSummaryChannel(slackCh, {
          archiveDir,
          clearArchiveFirst: i === 0,
          pauseAfter: i < channelCount - 1,
          onProgress: (label) => reportProgress(label, channelName),
        });
        completedSteps += 1;
        reportProgress(
          `Archive complete for #${channelName} (${completedSteps}/${totalSteps})`,
          channelName,
        );
        await yieldToEventLoop();

        workDb = new Database(sqlitePath, { readonly: true });
        try {
          const resolvedInArchive = resolveWeeklySlackChannelInArchive(
            workDb,
            channelName,
            slackCh.id,
          );
          if (!resolvedInArchive) {
            throw new Error(
              `Channel #${channelName} missing in archive after slackdump (${sqlitePath}).`,
            );
          }
          resolved = resolvedInArchive;
          const labels = loadSlackUserDisplayNames(workDb);
          const chWindow = computeChannelWindow(
            workDb,
            resolved.channelId,
            options?.windowEnd,
          );
          windowStart = chWindow.start;
          windowEnd = chWindow.end;
          reportWindow = extendReportWindow(reportWindow, windowStart, windowEnd);

          reportProgress(
            `Summarizing #${channelName} (${i + 1}/${channelCount})…`,
            channelName,
          );
          await yieldToEventLoop();

          let result: WeeklySlackSummaryChannelResult;
          try {
            result = await summarizeWeeklyChannelInDb(workDb, resolved, {
              windowStart,
              windowEnd,
              userLabels: labels,
              additionalContext: options?.additionalContext,
              llmConfig: cfg,
            });
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            result = {
              channelName,
              channelId: resolved.channelId,
              messageCountInWindow: 0,
              uniqueAuthors: 0,
              transcriptIncluded: 0,
              transcriptTruncated: false,
              summaryMarkdown: "",
              error: message,
            };
          }

          channelResults.push(result);
          completedSteps += 1;
          emit?.({
            type: "channel_complete",
            channel: result,
            completed: completedSteps,
            total: totalSteps,
            meta: {
              windowStartIso: windowStart.toISOString(),
              windowEndIso: windowEnd.toISOString(),
              windowDays: WINDOW_DAYS,
              channelIndex: i + 1,
              channelCount,
            },
          });
          reportProgress(
            `Finished #${channelName} (${completedSteps}/${totalSteps})`,
            channelName,
          );
          await yieldToEventLoop();
        } finally {
          workDb.close();
        }
        continue;
      }

      resolved = resolvedChannels![i]!;
      windowStart = reportWindow!.start;
      windowEnd = reportWindow!.end;

      reportProgress(
        `Summarizing #${resolved.channelName} (${i + 1}/${channelCount})…`,
        resolved.channelName,
      );
      await yieldToEventLoop();

      let result: WeeklySlackSummaryChannelResult;
      try {
        result = await summarizeWeeklyChannelInDb(workDb!, resolved, {
          windowStart,
          windowEnd,
          userLabels: userLabels!,
          additionalContext: options?.additionalContext,
          llmConfig: cfg,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        result = {
          channelName: resolved.channelName,
          channelId: resolved.channelId,
          messageCountInWindow: 0,
          uniqueAuthors: 0,
          transcriptIncluded: 0,
          transcriptTruncated: false,
          summaryMarkdown: "",
          error: message,
        };
      }

      channelResults.push(result);
      completedSteps += 1;
      emit?.({
        type: "channel_complete",
        channel: result,
        completed: completedSteps,
        total: totalSteps,
        meta: {
          windowStartIso: windowStart.toISOString(),
          windowEndIso: windowEnd.toISOString(),
          windowDays: WINDOW_DAYS,
          channelIndex: i + 1,
          channelCount,
        },
      });
      reportProgress(
        `Finished #${resolved.channelName} (${completedSteps}/${totalSteps})`,
        resolved.channelName,
      );
      await yieldToEventLoop();
    }
  } finally {
    db?.close();
  }

  if (!sqlitePath) {
    sqlitePath = resolveWeeklySlackSummarySqlitePath();
  }

  let archiveUpdatedAtIso: string | null = null;
  try {
    archiveUpdatedAtIso = statSync(sqlitePath).mtime.toISOString();
  } catch {
    archiveUpdatedAtIso = null;
  }

  const finalWindow = reportWindow ?? {
    start: new Date(Date.now() - WINDOW_DAYS * MS_PER_DAY),
    end: new Date(),
  };

  return {
    version: 1,
    windowDays: WINDOW_DAYS,
    windowStartIso: finalWindow.start.toISOString(),
    windowEndIso: finalWindow.end.toISOString(),
    sqlitePath,
    archiveUpdatedAtIso,
    fetchedFromSlack,
    additionalContextPresent: Boolean(options?.additionalContext?.trim()),
    channels: channelResults,
  };
}

export async function saveWeeklySlackSummaryRun(
  prisma: PrismaClient,
  report: WeeklySlackSummaryRunReport,
): Promise<{ id: string; createdAt: Date }> {
  const row = await prisma.weeklySlackSummaryRun.create({
    data: {
      reportJson: JSON.parse(JSON.stringify(report)) as object,
    },
    select: { id: true, createdAt: true },
  });
  return { id: row.id, createdAt: row.createdAt ?? new Date() };
}
