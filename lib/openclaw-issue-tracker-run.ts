import "server-only";

import { statSync } from "node:fs";
import type { PrismaClient } from "@/generated/prisma/client";
import { extractOpenclawIssuesFromSlack } from "@/lib/openclaw-issue-tracker-analysis";
import {
  OPENCLAW_ISSUE_TRACKER_CHANNEL_ID,
  OPENCLAW_ISSUE_TRACKER_CHANNEL_NAME,
} from "@/lib/openclaw-issue-tracker-channel";
import {
  filterMessagesSince,
  formatWeeklySlackTranscript,
  maxMessageTs,
  queryChannelMaxTs,
  queryChannelMessagesWithText,
} from "@/lib/openclaw-issue-tracker-messages";
import { resolveOpenclawIssueReporterNames } from "@/lib/openclaw-issue-tracker-resolve-names";
import { loadSlackUserDisplayNamesEnriched } from "@/lib/mentorship-slack-users";
import { applyManualIssueOverrides } from "@/lib/openclaw-issue-tracker-overrides";
import { parseOpenclawIssueTrackerRunReport } from "@/lib/openclaw-issue-tracker-saved";
import {
  defaultOpenclawIssueTrackerSqlitePath,
  fetchOpenclawIssueTrackerArchive,
  openOpenclawIssueTrackerDb,
  resolveOpenclawIssueTrackerChannelInDb,
  resolveOpenclawIssueTrackerSqlitePath,
} from "@/lib/openclaw-issue-tracker-slackdump";
import type { OpenclawIssueTrackerRunReport } from "@/lib/openclaw-issue-tracker-types";
import type { OpenclawIssueTrackerStreamEvent } from "@/lib/openclaw-issue-tracker-stream";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";

export type RunOpenclawIssueTrackerOptions = {
  fetchFromSlack?: boolean;
  forceFullRefresh?: boolean;
  /** slackdump `-channel-users` for richer S_USER profiles. */
  includeChannelUsers?: boolean;
  sqlitePath?: string;
  onEvent?: (event: OpenclawIssueTrackerStreamEvent) => void;
};

async function yieldToEventLoop(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

async function loadPriorRun(
  prisma: PrismaClient,
): Promise<{ id: string; report: OpenclawIssueTrackerRunReport } | null> {
  const latest = await prisma.openclawIssueTrackerRun.findFirst({
    orderBy: { createdAt: "desc" },
  });
  if (!latest) return null;
  const report = parseOpenclawIssueTrackerRunReport(latest.reportJson);
  if (!report) return null;
  return { id: latest.id, report };
}

export async function runOpenclawIssueTracker(
  prisma: PrismaClient,
  options?: RunOpenclawIssueTrackerOptions,
): Promise<OpenclawIssueTrackerRunReport> {
  const emit = options?.onEvent;
  const fetchFromSlack = options?.fetchFromSlack !== false;
  const totalSteps = fetchFromSlack ? 2 : 1;
  let completedSteps = 0;

  const prior = await loadPriorRun(prisma);
  const isFirstRun = prior == null;

  const reportProgress = (label: string) => {
    emit?.({
      type: "progress",
      completed: completedSteps,
      total: totalSteps,
      label,
    });
  };

  emit?.({
    type: "start",
    total: totalSteps,
    fetchingFromSlack: fetchFromSlack,
    isFirstRun,
  });

  const llmConfig = await resolveLlmConfig(prisma);
  assertLlmConfigured(llmConfig);

  let sqlitePath = options?.sqlitePath?.trim() ?? "";
  let fetchedFromSlack = false;

  if (fetchFromSlack) {
    reportProgress(
      isFirstRun
        ? "Fetching full Slack history…"
        : "Fetching new Slack messages since last run…",
    );
    await yieldToEventLoop();
    const fetched = await fetchOpenclawIssueTrackerArchive({
      forceFullRefresh: options?.forceFullRefresh,
      includeChannelUsers: options?.includeChannelUsers,
      onProgress: reportProgress,
    });
    sqlitePath = fetched.sqlitePath;
    fetchedFromSlack = true;
    completedSteps += 1;
    reportProgress("Slack archive updated.");
    await yieldToEventLoop();
  }

  if (!sqlitePath) {
    sqlitePath = resolveOpenclawIssueTrackerSqlitePath() ?? "";
  }
  if (!sqlitePath) {
    throw new Error(
      `No slackdump archive found for #${OPENCLAW_ISSUE_TRACKER_CHANNEL_NAME}. Run with Slack fetch enabled, or run \`npm run openclaw-issue-tracker:fetch\`.`,
    );
  }

  reportProgress("Loading messages from archive…");
  await yieldToEventLoop();

  const db = openOpenclawIssueTrackerDb(sqlitePath);
  try {
    const channel =
      resolveOpenclawIssueTrackerChannelInDb(db) ?? {
        channelId: OPENCLAW_ISSUE_TRACKER_CHANNEL_ID,
        channelName: OPENCLAW_ISSUE_TRACKER_CHANNEL_NAME,
      };

    const userLabels = loadSlackUserDisplayNamesEnriched(db, channel.channelId);
    const allMessages = queryChannelMessagesWithText(db, channel.channelId);
    const sinceTsExclusive = prior?.report.syncedThroughTs ?? 0;
    const messagesToAnalyze = filterMessagesSince(allMessages, sinceTsExclusive);

    const windowStart =
      sinceTsExclusive > 0
        ? new Date(sinceTsExclusive * 1000)
        : allMessages.length > 0
          ? new Date(allMessages[0]!.ts * 1000)
          : new Date();

    const maxTs =
      messagesToAnalyze.length > 0
        ? maxMessageTs(messagesToAnalyze)
        : queryChannelMaxTs(db, channel.channelId);
    const windowEnd = maxTs > 0 ? new Date(maxTs * 1000) : new Date();

    const { transcript, truncated, includedCount } = formatWeeklySlackTranscript(
      messagesToAnalyze,
      userLabels,
      { maxMessages: 600, maxCharsPerMessage: 800 },
    );

    reportProgress(
      isFirstRun
        ? `Analyzing ${includedCount} messages (full history)…`
        : `Analyzing ${includedCount} new message(s) since last run…`,
    );
    await yieldToEventLoop();

    let issues = prior?.report.issues ?? [];
    let analysisNotes: string | null = null;

    if (messagesToAnalyze.length > 0 || isFirstRun) {
      const extracted = await extractOpenclawIssuesFromSlack({
        transcript,
        transcriptTruncated: truncated,
        messageCount: includedCount,
        windowStartIso: windowStart.toISOString(),
        windowEndIso: windowEnd.toISOString(),
        isFirstRun,
        priorIssues: prior?.report.issues ?? [],
        llmConfig,
      });
      issues = resolveOpenclawIssueReporterNames(
        applyManualIssueOverrides(prior?.report.issues ?? [], extracted.issues),
        userLabels,
      );
      analysisNotes = extracted.analysisNotes;
    } else {
      analysisNotes =
        "No new messages since the previous run; issue list unchanged.";
      issues = resolveOpenclawIssueReporterNames(issues, userLabels);
    }

    completedSteps = totalSteps;
    reportProgress("Done.");

    let archiveUpdatedAtIso: string | null = null;
    try {
      archiveUpdatedAtIso = statSync(sqlitePath).mtime.toISOString();
    } catch {
      archiveUpdatedAtIso = null;
    }

    const syncedThroughTs =
      messagesToAnalyze.length > 0
        ? maxMessageTs(messagesToAnalyze)
        : sinceTsExclusive > 0
          ? sinceTsExclusive
          : maxTs;

    return {
      version: 1,
      channelName: channel.channelName,
      channelId: channel.channelId,
      sqlitePath,
      archiveUpdatedAtIso,
      fetchedFromSlack,
      isFirstRun,
      syncedThroughTs,
      syncedThroughIso: new Date(syncedThroughTs * 1000).toISOString(),
      messagesAnalyzed: includedCount,
      totalMessagesInArchive: allMessages.length,
      newMessagesSinceLastRun: messagesToAnalyze.length,
      priorRunId: prior?.id ?? null,
      issues,
      analysisNotes,
    };
  } finally {
    db.close();
  }
}

export async function saveOpenclawIssueTrackerRun(
  prisma: PrismaClient,
  report: OpenclawIssueTrackerRunReport,
): Promise<{ id: string; createdAt: Date }> {
  const row = await prisma.openclawIssueTrackerRun.create({
    data: {
      reportJson: JSON.parse(JSON.stringify(report)) as object,
    },
  });
  return { id: row.id, createdAt: row.createdAt };
}

export function defaultOpenclawIssueTrackerArchivePathForUi(): string {
  return defaultOpenclawIssueTrackerSqlitePath();
}
