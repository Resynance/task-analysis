import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { getCreatedByIdFromExtra } from "@/lib/explore/creator-from-extra";
import { fetchPromptLibraryMeta, type PromptLibraryMetaRow } from "@/lib/prompt-library-page";
import { getTaskLifecycleStatusFromExtra } from "@/lib/task-lifecycle";
import { taskLifecycleFilterShortLabel } from "@/lib/task-lifecycle-filter";
import { getEnvironmentLabel } from "@/lib/task-environment";
import { defaultWriterQualityAnalysisSqlitePath } from "@/lib/writer-quality-analysis-slackdump";
import { loadWriterQualitySlackFlaggedWriters } from "@/lib/writer-quality-analysis-slack";
import type {
  WriterQualityAnalysisReport,
  WriterQualityFlaggedWriter,
  WriterQualityTaskRow,
} from "@/lib/writer-quality-analysis-types";

export { WRITER_QUALITY_ANALYSIS_WINDOW_DAYS } from "@/lib/writer-quality-analysis-channel";

export type {
  WriterQualityAnalysisReport,
  WriterQualityFlaggedWriter,
  WriterQualityTaskRow,
} from "@/lib/writer-quality-analysis-types";

export type BuildWriterQualityAnalysisResult =
  | { ok: true; report: WriterQualityAnalysisReport }
  | { ok: false; error: string; sqlitePath: string | null };

function promptActivityAt(row: PromptLibraryMetaRow): Date {
  return row.sourceCreated ?? row.createdAt;
}

function promptToTaskRow(row: PromptLibraryMetaRow): WriterQualityTaskRow {
  const lifecycleStatus = getTaskLifecycleStatusFromExtra(row.extra);
  return {
    id: row.id,
    sourceKey: row.sourceKey,
    projectKey: row.projectKey,
    envKey: row.envKey,
    envLabel: getEnvironmentLabel(row.envKey),
    score: row.score ?? null,
    lifecycleStatus,
    lifecycleLabel: lifecycleStatus
      ? taskLifecycleFilterShortLabel(lifecycleStatus)
      : "No status (legacy)",
    createdAtIso: row.createdAt.toISOString(),
    sourceCreatedIso: row.sourceCreated?.toISOString() ?? null,
  };
}

function attachTasksToFlaggedWriters(
  writers: WriterQualityFlaggedWriter[],
  promptsByCreator: Map<string, PromptLibraryMetaRow[]>,
  windowStart: Date,
  windowEnd: Date,
): WriterQualityFlaggedWriter[] {
  return writers.map((writer) => {
    const tasks =
      writer.userId != null
        ? (promptsByCreator.get(writer.userId.toLowerCase()) ?? [])
            .filter((row) => {
              const at = promptActivityAt(row);
              return at >= windowStart && at <= windowEnd;
            })
            .map(promptToTaskRow)
            .sort(
              (a, b) =>
                Date.parse(b.sourceCreatedIso ?? b.createdAtIso) -
                Date.parse(a.sourceCreatedIso ?? a.createdAtIso),
            )
        : [];

    return {
      ...writer,
      tasksLast7Days: tasks,
      taskCountLast7Days: tasks.length,
    };
  });
}

export async function buildWriterQualityAnalysisReport(
  prisma: PrismaClient,
  options?: { windowDays?: number; now?: Date },
): Promise<BuildWriterQualityAnalysisResult> {
  const loaded = await loadWriterQualitySlackFlaggedWriters(options);
  if (!loaded.ok) {
    return {
      ok: false,
      error: loaded.error,
      sqlitePath: loaded.sqlitePath,
    };
  }

  const windowStart = new Date(loaded.windowStartIso);
  const windowEnd = new Date(loaded.windowEndIso);

  const promptMeta = await fetchPromptLibraryMeta(prisma);
  const promptsByCreator = new Map<string, PromptLibraryMetaRow[]>();
  for (const row of promptMeta) {
    const creatorId = getCreatedByIdFromExtra(row.extra)?.toLowerCase();
    if (!creatorId) continue;
    const list = promptsByCreator.get(creatorId) ?? [];
    list.push(row);
    promptsByCreator.set(creatorId, list);
  }

  const flaggedWriters = attachTasksToFlaggedWriters(
    loaded.flaggedWriters,
    promptsByCreator,
    windowStart,
    windowEnd,
  );

  return {
    ok: true,
    report: {
      channelName: loaded.channelName,
      windowDays: loaded.windowDays,
      windowStartIso: loaded.windowStartIso,
      windowEndIso: loaded.windowEndIso,
      generatedAtIso: loaded.generatedAtIso,
      sqlitePath: loaded.sqlitePath,
      archiveUpdatedAtIso: loaded.archiveUpdatedAtIso,
      messageCountInWindow: loaded.messageCountInWindow,
      alertMessageCount: loaded.alertMessageCount,
      flaggedWriters,
      unmatchedFlagCount: loaded.unmatchedFlagCount,
    },
  };
}

export function defaultWriterQualityArchivePathForUi(): string {
  return defaultWriterQualityAnalysisSqlitePath();
}
