import { z } from "zod";
import type { OpenclawIssueTrackerRunReport } from "@/lib/openclaw-issue-tracker-types";

const issueStatusSchema = z.enum([
  "open",
  "in_progress",
  "resolved",
  "wont_fix",
  "duplicate",
]);

const trackedIssueSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  status: issueStatusSchema,
  reportedAtIso: z.string().nullable(),
  lastUpdatedAtIso: z.string().nullable(),
  reportedBy: z.string().nullable(),
  sourceMessageTs: z.array(z.string()),
  notes: z.string().nullable(),
  statusLocked: z.boolean().optional(),
  manualOrigin: z.boolean().optional(),
});

export const openclawIssueTrackerRunReportSchema = z.object({
  version: z.literal(1),
  channelName: z.string(),
  channelId: z.string(),
  sqlitePath: z.string(),
  archiveUpdatedAtIso: z.string().nullable(),
  fetchedFromSlack: z.boolean(),
  isFirstRun: z.boolean(),
  syncedThroughTs: z.number(),
  syncedThroughIso: z.string(),
  messagesAnalyzed: z.number(),
  totalMessagesInArchive: z.number(),
  newMessagesSinceLastRun: z.number(),
  priorRunId: z.string().nullable(),
  issues: z.array(trackedIssueSchema),
  analysisNotes: z.string().nullable(),
});

export function parseOpenclawIssueTrackerRunReport(
  json: unknown,
): OpenclawIssueTrackerRunReport | null {
  const parsed = openclawIssueTrackerRunReportSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}
