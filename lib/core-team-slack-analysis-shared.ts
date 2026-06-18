import type { CoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-shared";

/** Client-safe types for core team Slack engagement analysis. */

/** Activity counts and LLM transcripts use messages from this rolling window. */
export const CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS = 30;

const MS_PER_DAY = 86_400_000;

export type CoreTeamSlackAnalysisActivityWindow = {
  windowDays: number;
  sinceIso: string;
  untilIso: string;
};

export function coreTeamSlackAnalysisActivityWindow(
  now: Date = new Date(),
): CoreTeamSlackAnalysisActivityWindow & { sinceSec: number; untilSec: number } {
  const untilMs = now.getTime();
  const sinceMs = untilMs - CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS * MS_PER_DAY;
  const sinceSec = sinceMs / 1000;
  const untilSec = untilMs / 1000;
  return {
    windowDays: CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS,
    sinceIso: new Date(sinceMs).toISOString(),
    untilIso: now.toISOString(),
    sinceSec,
    untilSec,
  };
}

export type CoreTeamSlackArchiveTimeWindow = {
  windowDays: number;
  sinceIso: string;
  untilIso: string;
  /** slackdump `-time-from` / `-time-to` (UTC, YYYY-MM-DDTHH:MM:SS). Archive only — not valid on `resume`. */
  timeFrom: string;
  timeTo: string;
};

function formatSlackdumpUtcTimestamp(date: Date): string {
  return date.toISOString().slice(0, 19);
}

/** Rolling archive window for slackdump fetch/resume (page-initiated refreshes). */
export function coreTeamSlackArchiveTimeWindow(
  now: Date = new Date(),
  windowDays: number = CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS,
): CoreTeamSlackArchiveTimeWindow {
  const sinceMs = now.getTime() - windowDays * MS_PER_DAY;
  const since = new Date(sinceMs);
  return {
    windowDays,
    sinceIso: since.toISOString(),
    untilIso: now.toISOString(),
    timeFrom: formatSlackdumpUtcTimestamp(since),
    timeTo: formatSlackdumpUtcTimestamp(now),
  };
}

export function slackdumpTimeWindowArgs(
  timeWindow: Pick<CoreTeamSlackArchiveTimeWindow, "timeFrom" | "timeTo">,
): string[] {
  return ["-time-from", timeWindow.timeFrom, "-time-to", timeWindow.timeTo];
}

/** `slackdump resume` accepts only archive dir + channel id (no time window flags). */
export function slackdumpResumeArgs(archiveDir: string, channelId: string): string[] {
  return ["resume", archiveDir, channelId];
}

export function filterSlackHumanMessagesInWindow<T extends { ts: number }>(
  messages: T[],
  sinceSec: number,
  untilSec: number,
): T[] {
  return messages.filter((message) => message.ts >= sinceSec && message.ts <= untilSec);
}

export function coreTeamSlackAnalysisShortChannelLabel(channelName: string): string {
  return channelName.replace(/^ext-fleet-/i, "");
}

export type CoreTeamSlackAnalysisChannelActivity = {
  channelName: string;
  channelId: string | null;
  messageCount: number;
  responseCount: number;
};

export type CoreTeamSlackAnalysisUserRow = {
  slackUserId: string;
  /** Best-effort Slack label, usually `Name (@username)` or `@username`. */
  slackLabel: string | null;
  displayName: string | null;
  email: string | null;
  username: string | null;
  messageCount: number;
  responseCount: number;
  totalActivity: number;
  channels: CoreTeamSlackAnalysisChannelActivity[];
  /** Optional LLM helpfulness / engagement review for this Slack user. */
  slackEngagement: CoreTeamApplicantSlackEngagementAnalysis | null;
};

export function coreTeamSlackAnalysisUserPrimaryLabel(
  user: CoreTeamSlackAnalysisUserRow,
): string {
  if (user.slackLabel?.trim()) return user.slackLabel.trim();
  if (user.username?.trim()) return `@${user.username.trim()}`;
  if (user.displayName?.trim()) return user.displayName.trim();
  return user.slackUserId;
}

export type CoreTeamSlackAnalysisDashboard = {
  computedAtIso: string | null;
  unavailableReason: string | null;
  archiveSqlitePath: string;
  archiveUpdatedAtIso: string | null;
  usingWeeklyFallback: boolean;
  channelNames: string[];
  /** Slack channel used to exclude existing core team members from the list. */
  excludeChannelName: string;
  excludedCoreTeamMemberCount: number;
  /** Rolling window used for message/response totals (from page load time). */
  activityWindow: CoreTeamSlackAnalysisActivityWindow;
  users: CoreTeamSlackAnalysisUserRow[];
};
