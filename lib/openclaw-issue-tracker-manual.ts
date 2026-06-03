import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  OPENCLAW_ISSUE_TRACKER_CHANNEL_ID,
  OPENCLAW_ISSUE_TRACKER_CHANNEL_NAME,
} from "@/lib/openclaw-issue-tracker-channel";
import {
  buildManualIssue,
  ensureUniqueIssueId,
  mergeIssueUpdate,
  slugFromIssueTitle,
} from "@/lib/openclaw-issue-tracker-overrides";
import { parseOpenclawIssueTrackerRunReport } from "@/lib/openclaw-issue-tracker-saved";
import { defaultOpenclawIssueTrackerSqlitePath } from "@/lib/openclaw-issue-tracker-slackdump";
import type {
  OpenclawIssueStatus,
  OpenclawIssueTrackerRunReport,
  OpenclawTrackedIssue,
} from "@/lib/openclaw-issue-tracker-types";
import { saveOpenclawIssueTrackerRun } from "@/lib/openclaw-issue-tracker-run";

function emptyReport(): OpenclawIssueTrackerRunReport {
  return {
    version: 1,
    channelName: OPENCLAW_ISSUE_TRACKER_CHANNEL_NAME,
    channelId: OPENCLAW_ISSUE_TRACKER_CHANNEL_ID,
    sqlitePath: defaultOpenclawIssueTrackerSqlitePath(),
    archiveUpdatedAtIso: null,
    fetchedFromSlack: false,
    isFirstRun: true,
    syncedThroughTs: 0,
    syncedThroughIso: new Date(0).toISOString(),
    messagesAnalyzed: 0,
    totalMessagesInArchive: 0,
    newMessagesSinceLastRun: 0,
    priorRunId: null,
    issues: [],
    analysisNotes: null,
  };
}

async function loadLatestReport(
  prisma: PrismaClient,
): Promise<{ id: string | null; report: OpenclawIssueTrackerRunReport }> {
  const latest = await prisma.openclawIssueTrackerRun.findFirst({
    orderBy: { createdAt: "desc" },
  });
  if (!latest) return { id: null, report: emptyReport() };
  const report = parseOpenclawIssueTrackerRunReport(latest.reportJson);
  if (!report) return { id: null, report: emptyReport() };
  return { id: latest.id, report };
}

function snapshotFromManualEdit(
  prior: OpenclawIssueTrackerRunReport,
  priorRunId: string | null,
  issues: OpenclawTrackedIssue[],
  analysisNotes: string,
): OpenclawIssueTrackerRunReport {
  return {
    ...prior,
    fetchedFromSlack: false,
    isFirstRun: false,
    priorRunId,
    issues,
    messagesAnalyzed: 0,
    newMessagesSinceLastRun: 0,
    analysisNotes,
  };
}

export async function createManualOpenclawIssue(
  prisma: PrismaClient,
  input: {
    title: string;
    description: string;
    status: OpenclawIssueStatus;
    notes?: string | null;
    reportedBy?: string | null;
    id?: string | null;
  },
): Promise<{ id: string; createdAt: Date; report: OpenclawIssueTrackerRunReport }> {
  const { id: priorRunId, report: prior } = await loadLatestReport(prisma);
  const existingIds = new Set(prior.issues.map((issue) => issue.id));
  const baseId = input.id?.trim() || slugFromIssueTitle(input.title);
  const issueId = ensureUniqueIssueId(baseId, existingIds);

  const issue = buildManualIssue({
    id: issueId,
    title: input.title,
    description: input.description,
    status: input.status,
    notes: input.notes,
    reportedBy: input.reportedBy,
  });

  const nextReport = snapshotFromManualEdit(
    prior,
    priorRunId,
    [...prior.issues, issue],
    `Manual issue added: ${issue.title}`,
  );

  const saved = await saveOpenclawIssueTrackerRun(prisma, nextReport);
  return { ...saved, report: nextReport };
}

export async function updateManualOpenclawIssue(
  prisma: PrismaClient,
  input: {
    id: string;
    title?: string;
    description?: string;
    status?: OpenclawIssueStatus;
    notes?: string | null;
    reportedBy?: string | null;
  },
): Promise<{ id: string; createdAt: Date; report: OpenclawIssueTrackerRunReport }> {
  const { id: priorRunId, report: prior } = await loadLatestReport(prisma);
  const index = prior.issues.findIndex((issue) => issue.id === input.id);
  if (index < 0) {
    throw new Error(`Issue not found: ${input.id}`);
  }

  const updated = mergeIssueUpdate(prior.issues[index]!, {
    title: input.title,
    description: input.description,
    status: input.status,
    notes: input.notes,
    reportedBy: input.reportedBy,
  });

  const issues = [...prior.issues];
  issues[index] = updated;

  const nextReport = snapshotFromManualEdit(
    prior,
    priorRunId,
    issues,
    `Manual update: ${updated.title}`,
  );

  const saved = await saveOpenclawIssueTrackerRun(prisma, nextReport);
  return { ...saved, report: nextReport };
}
