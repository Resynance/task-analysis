export type OpenclawIssueStatus =
  | "open"
  | "in_progress"
  | "resolved"
  | "wont_fix"
  | "duplicate";

export type OpenclawTrackedIssue = {
  /** Stable slug reused across runs when the same underlying issue is recognized. */
  id: string;
  title: string;
  description: string;
  status: OpenclawIssueStatus;
  reportedAtIso: string | null;
  lastUpdatedAtIso: string | null;
  reportedBy: string | null;
  /** Slack message timestamps (decimal string) that support this issue. */
  sourceMessageTs: string[];
  notes: string | null;
  /** Operator-set status; Slack/LLM runs must not change it. */
  statusLocked?: boolean;
  /** Created manually; kept across Slack runs even if the model omits it. */
  manualOrigin?: boolean;
};

export type OpenclawIssueTrackerRunReport = {
  version: 1;
  channelName: string;
  channelId: string;
  sqlitePath: string;
  archiveUpdatedAtIso: string | null;
  fetchedFromSlack: boolean;
  isFirstRun: boolean;
  /** Unix seconds — latest message timestamp included in this analysis pass. */
  syncedThroughTs: number;
  syncedThroughIso: string;
  messagesAnalyzed: number;
  totalMessagesInArchive: number;
  newMessagesSinceLastRun: number;
  priorRunId: string | null;
  issues: OpenclawTrackedIssue[];
  analysisNotes: string | null;
};
