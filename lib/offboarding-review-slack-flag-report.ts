import "server-only";

import { statSync } from "node:fs";
import { OFFBOARDING_REVIEW_SLACK_CHANNEL_NAME } from "@/lib/offboarding-review-slack-channel";
import {
  offboardingSlackMessagesForThreadSearch,
  queryOffboardingSlackChannelMessages,
  type OffboardingSlackChannelMessage,
} from "@/lib/offboarding-review-slack-messages";
import {
  findOffboardingSlackThreadForUser,
} from "@/lib/offboarding-review-slack-thread-search";
import { formatOffboardingSlackReactionFlagSummary } from "@/lib/offboarding-review-slack-reaction-flags";
import {
  analyzeOffboardingSlackThread,
  hasOffboardingThreadFlag,
  listOffboardingSlackThreadRootTs,
  offboardingThreadFlagOnRoot,
  type OffboardingSlackThreadAnalysis,
} from "@/lib/offboarding-review-slack-thread-analysis";
import {
  deriveOffboardingSlackThreadIdentity,
  matchDashboardUserToThread,
} from "@/lib/offboarding-review-slack-thread-identity";
import { filterOffboardingWorkerReviewThreads } from "@/lib/offboarding-review-slack-worker-thread";
import { loadSlackUserDisplayNamesEnriched } from "@/lib/mentorship-slack-users";
import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";
import {
  OFFBOARDING_SLACK_FLAG_REPORT_RECENT_DAYS,
  OFFBOARDING_SLACK_FLAG_REPORT_WARN_STALE_DAYS,
  type OffboardingSlackFlagReport,
  type OffboardingSlackFlagReportCategory,
  type OffboardingSlackFlagReportEntry,
  type OffboardingSlackFlagReportUserInput,
  OFFBOARDING_SLACK_FLAG_REPORT_CATEGORY_ORDER,
} from "@/lib/offboarding-review-slack-flag-report-types";
export type {
  OffboardingSlackFlagReport,
  OffboardingSlackFlagReportCategory,
  OffboardingSlackFlagReportEntry,
  OffboardingSlackFlagReportUserInput,
} from "@/lib/offboarding-review-slack-flag-report-types";
export {
  OFFBOARDING_SLACK_FLAG_REPORT_CATEGORY_LABELS,
  OFFBOARDING_SLACK_FLAG_REPORT_CATEGORY_ORDER,
  OFFBOARDING_SLACK_FLAG_REPORT_RECENT_DAYS,
  OFFBOARDING_SLACK_FLAG_REPORT_WARN_STALE_DAYS,
} from "@/lib/offboarding-review-slack-flag-report-types";
import {
  fetchOffboardingReviewSlackArchive,
  openOffboardingReviewSlackDb,
  resolveOffboardingReviewSlackChannelInDb,
  resolveOffboardingReviewSlackSqlitePath,
} from "@/lib/offboarding-review-slackdump";
import { slackThreadTsToIso } from "@/lib/offboarding-review-thread-action";
import { syncOffboardingDashboardSlackThreadsFromFlagReport } from "@/lib/offboarding-review-slack-flag-report-sync";
import type { OffboardingReviewRoster } from "@/lib/offboarding-review-roster";
import type { OffboardingReviewSlackThreadSnapshot } from "@/lib/offboarding-review-shared";
import type { OffboardingReviewUserStatusRecord } from "@/lib/offboarding-review-workflow-status";

const MS_PER_DAY = 86_400_000;

function threadRootTs(msg: OffboardingSlackChannelMessage): string {
  return msg.threadTs?.trim() || msg.tsRaw;
}

function messagesForThread(
  messages: OffboardingSlackChannelMessage[],
  rootTs: string,
): OffboardingSlackChannelMessage[] {
  return messages.filter((msg) => threadRootTs(msg) === rootTs);
}

function daysSinceTsSec(tsSec: number, nowMs: number): number {
  return (nowMs - tsSec * 1000) / MS_PER_DAY;
}

function isRecentThread(
  analysis: OffboardingSlackThreadAnalysis,
  nowMs: number,
  recentWindowDays: number,
): boolean {
  return daysSinceTsSec(analysis.threadRootTsSec, nowMs) <= recentWindowDays;
}

export function qualifiesOffboardActionCompleted(
  analysis: OffboardingSlackThreadAnalysis | null,
  nowMs: number,
  recentWindowDays = OFFBOARDING_SLACK_FLAG_REPORT_RECENT_DAYS,
): boolean {
  if (!analysis || !isRecentThread(analysis, nowMs, recentWindowDays)) return false;
  return (
    offboardingThreadFlagOnRoot(analysis, "offboard") &&
    hasOffboardingThreadFlag(analysis, "action_completed")
  );
}

export function qualifiesWarnStaleNoFollowUp(
  analysis: OffboardingSlackThreadAnalysis | null,
  nowMs: number,
  warnStaleDays = OFFBOARDING_SLACK_FLAG_REPORT_WARN_STALE_DAYS,
): boolean {
  if (!analysis) return false;
  if (!offboardingThreadFlagOnRoot(analysis, "warn")) return false;
  if (hasOffboardingThreadFlag(analysis, "follow_up_completed")) return false;
  return daysSinceTsSec(analysis.threadRootTsSec, nowMs) >= warnStaleDays;
}

export function qualifiesWarnApplied(
  analysis: OffboardingSlackThreadAnalysis | null,
  nowMs: number,
  recentWindowDays = OFFBOARDING_SLACK_FLAG_REPORT_RECENT_DAYS,
  warnStaleDays = OFFBOARDING_SLACK_FLAG_REPORT_WARN_STALE_DAYS,
): boolean {
  if (!analysis || !isRecentThread(analysis, nowMs, recentWindowDays)) return false;
  if (!offboardingThreadFlagOnRoot(analysis, "warn")) return false;
  if (qualifiesWarnStaleNoFollowUp(analysis, nowMs, warnStaleDays)) return false;
  return true;
}

export function qualifiesNoTagsAfter7Days(
  analysis: OffboardingSlackThreadAnalysis | null,
  nowMs: number,
  minAgeDays = OFFBOARDING_SLACK_FLAG_REPORT_RECENT_DAYS,
): boolean {
  if (!analysis) return false;
  if (daysSinceTsSec(analysis.threadRootTsSec, nowMs) < minAgeDays) return false;
  return analysis.flags.flags.length === 0;
}

export type OffboardingSlackFlagReportThreadInput = {
  threadTs: string;
  analysis: OffboardingSlackThreadAnalysis;
  displayName: string;
  email: string | null;
  userId: string | null;
  dashboardRowId: string | null;
  notes?: string | null;
};

function categorizeThread(
  analysis: OffboardingSlackThreadAnalysis,
  nowMs: number,
  recentWindowDays: number,
  warnStaleDays: number,
): OffboardingSlackFlagReportCategory {
  if (qualifiesOffboardActionCompleted(analysis, nowMs, recentWindowDays)) {
    return "offboard_action_completed";
  }
  if (qualifiesWarnStaleNoFollowUp(analysis, nowMs, warnStaleDays)) {
    return "warn_stale_no_follow_up";
  }
  if (qualifiesWarnApplied(analysis, nowMs, recentWindowDays, warnStaleDays)) {
    return "warn_applied";
  }
  if (qualifiesNoTagsAfter7Days(analysis, nowMs, recentWindowDays)) {
    return "no_tags_after_7_days";
  }
  return "remaining";
}

function entryFromThread(
  thread: OffboardingSlackFlagReportThreadInput,
  category: OffboardingSlackFlagReportCategory,
  notes: string | null = null,
): OffboardingSlackFlagReportEntry {
  return {
    threadTs: thread.threadTs,
    userId: thread.userId,
    dashboardRowId: thread.dashboardRowId,
    displayName: thread.displayName,
    email: thread.email,
    category,
    thread: thread.analysis,
    threadCreatedAtIso: slackThreadTsToIso(thread.analysis.threadTs),
    flagSummaryText: formatOffboardingSlackReactionFlagSummary(thread.analysis.flags),
    notes: notes ?? thread.notes ?? null,
  };
}

function sortFlagReportEntriesByName(
  entries: OffboardingSlackFlagReportEntry[],
): OffboardingSlackFlagReportEntry[] {
  return [...entries].sort((a, b) =>
    a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }),
  );
}

export function buildOffboardingSlackFlagReport(input: {
  threads: OffboardingSlackFlagReportThreadInput[];
  excludedOrgDiscussionThreads?: number;
  archivePath: string;
  archiveUpdatedAtIso: string | null;
  refreshedArchive: boolean;
  now?: Date;
  recentWindowDays?: number;
  warnStaleDays?: number;
}): OffboardingSlackFlagReport {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const recentWindowDays =
    input.recentWindowDays ?? OFFBOARDING_SLACK_FLAG_REPORT_RECENT_DAYS;
  const warnStaleDays =
    input.warnStaleDays ?? OFFBOARDING_SLACK_FLAG_REPORT_WARN_STALE_DAYS;
  const windowEndIso = now.toISOString();
  const windowStartIso = new Date(
    nowMs - recentWindowDays * MS_PER_DAY,
  ).toISOString();

  const categories: OffboardingSlackFlagReport["categories"] = {
    offboard_action_completed: [],
    warn_stale_no_follow_up: [],
    warn_applied: [],
    no_tags_after_7_days: [],
    remaining: [],
  };

  for (const thread of input.threads) {
    const category = categorizeThread(
      thread.analysis,
      nowMs,
      recentWindowDays,
      warnStaleDays,
    );
    const notes =
      category === "no_tags_after_7_days"
        ? "Thread is 7+ days old with no reaction flags."
        : thread.notes ?? null;
    categories[category].push(entryFromThread(thread, category, notes));
  }

  for (const category of OFFBOARDING_SLACK_FLAG_REPORT_CATEGORY_ORDER) {
    categories[category] = sortFlagReportEntriesByName(categories[category]);
  }

  const linkedDashboardUsers = input.threads.filter(
    (thread) => thread.dashboardRowId != null,
  ).length;

  return {
    generatedAtIso: windowEndIso,
    channelName: OFFBOARDING_REVIEW_SLACK_CHANNEL_NAME,
    sourceOfTruth: "slack",
    totalThreads: input.threads.length,
    excludedOrgDiscussionThreads: input.excludedOrgDiscussionThreads ?? 0,
    linkedDashboardUsers,
    archivePath: input.archivePath,
    archiveUpdatedAtIso: input.archiveUpdatedAtIso,
    refreshedArchive: input.refreshedArchive,
    recentWindowDays,
    warnStaleDays,
    windowStartIso,
    windowEndIso,
    categories,
  };
}

export function buildOffboardingSlackFlagReportThreads(input: {
  messages: OffboardingSlackChannelMessage[];
  channelId: string;
  dashboardUsers?: OffboardingSlackFlagReportUserInput[];
  slackDisplayNames?: Map<string, string>;
}): {
  threads: OffboardingSlackFlagReportThreadInput[];
  excludedOrgDiscussionThreads: number;
} {
  const dashboardUsers = input.dashboardUsers ?? [];
  const claimedDashboardIds = new Set<string>();
  const allRootTsList = listOffboardingSlackThreadRootTs(input.messages);
  const { workerReviewRootTs, excludedOrgDiscussionCount } =
    filterOffboardingWorkerReviewThreads(input.messages, allRootTsList);

  const threads = workerReviewRootTs.map((threadTs) => {
    const threadMessages = messagesForThread(input.messages, threadTs);
    const analysis = analyzeOffboardingSlackThread(
      input.messages,
      threadTs,
      { channelId: input.channelId },
    );
    const dashboardUser = matchDashboardUserToThread(
      threadMessages,
      dashboardUsers.filter((user) => !claimedDashboardIds.has(user.id)),
    );
    if (dashboardUser) claimedDashboardIds.add(dashboardUser.id);
    const identity = deriveOffboardingSlackThreadIdentity({
      messages: threadMessages,
      analysis,
      dashboardUser,
      dashboardUsers,
      slackDisplayNames: input.slackDisplayNames,
    });
    return {
      threadTs,
      analysis,
      displayName: identity.displayName,
      email: identity.email,
      userId: identity.userId,
      dashboardRowId: identity.dashboardRowId,
    };
  });

  return {
    threads,
    excludedOrgDiscussionThreads: excludedOrgDiscussionCount,
  };
}

export async function analyzeOffboardingSlackThreadsForUsers(input: {
  users: OffboardingSlackFlagReportUserInput[];
  sqlitePath?: string;
  now?: Date;
  recentWindowDays?: number;
}): Promise<{
  archivePath: string;
  archiveUpdatedAtIso: string | null;
  analysesByUserId: Map<string, OffboardingSlackThreadAnalysis | null>;
}> {
  const sqlitePath =
    input.sqlitePath ?? resolveOffboardingReviewSlackSqlitePath();
  if (!sqlitePath) {
    throw new Error(
      "No slackdump archive found. Fetch #offboarding-task-designers first.",
    );
  }

  const db = openOffboardingReviewSlackDb(sqlitePath);
  try {
    const channel = resolveOffboardingReviewSlackChannelInDb(db);
    if (!channel) {
      throw new Error(
        `#offboarding-task-designers is not in the slackdump archive.`,
      );
    }

    const messages = queryOffboardingSlackChannelMessages(db, channel.channelId);
    const searchRows = offboardingSlackMessagesForThreadSearch(messages);

    const analysesByUserId = new Map<string, OffboardingSlackThreadAnalysis | null>();

    for (const user of input.users) {
      const match = findOffboardingSlackThreadForUser(
        searchRows,
        {
          matchedDisplayName: user.matchedDisplayName,
          csvName: user.csvName,
          csvEmail: user.csvEmail,
        },
        { channelId: channel.channelId },
      );
      if (!match) {
        analysesByUserId.set(user.id, null);
        continue;
      }
      analysesByUserId.set(
        user.id,
        analyzeOffboardingSlackThread(messages, match.threadTs, {
          channelId: channel.channelId,
        }),
      );
    }

    let archiveUpdatedAtIso: string | null = null;
    try {
      archiveUpdatedAtIso = new Date(statSync(sqlitePath).mtimeMs).toISOString();
    } catch {
      archiveUpdatedAtIso = null;
    }

    return {
      archivePath: sqlitePath,
      archiveUpdatedAtIso,
      analysesByUserId,
    };
  } finally {
    db.close();
  }
}

export async function analyzeOffboardingSlackThreadsFromArchive(input: {
  dashboardUsers?: OffboardingSlackFlagReportUserInput[];
  sqlitePath?: string;
}): Promise<{
  archivePath: string;
  archiveUpdatedAtIso: string | null;
  threads: OffboardingSlackFlagReportThreadInput[];
  excludedOrgDiscussionThreads: number;
}> {
  const sqlitePath =
    input.sqlitePath ?? resolveOffboardingReviewSlackSqlitePath();
  if (!sqlitePath) {
    throw new Error(
      "No slackdump archive found. Fetch #offboarding-task-designers first.",
    );
  }

  const db = openOffboardingReviewSlackDb(sqlitePath);
  try {
    const channel = resolveOffboardingReviewSlackChannelInDb(db);
    if (!channel) {
      throw new Error(
        `#offboarding-task-designers is not in the slackdump archive.`,
      );
    }

    const messages = queryOffboardingSlackChannelMessages(db, channel.channelId);
    const slackDisplayNames = loadSlackUserDisplayNamesEnriched(
      db as SqliteQuery,
      channel.channelId,
    );
    const built = buildOffboardingSlackFlagReportThreads({
      messages,
      channelId: channel.channelId,
      dashboardUsers: input.dashboardUsers,
      slackDisplayNames,
    });

    let archiveUpdatedAtIso: string | null = null;
    try {
      archiveUpdatedAtIso = new Date(statSync(sqlitePath).mtimeMs).toISOString();
    } catch {
      archiveUpdatedAtIso = null;
    }

    return {
      archivePath: sqlitePath,
      archiveUpdatedAtIso,
      threads: built.threads,
      excludedOrgDiscussionThreads: built.excludedOrgDiscussionThreads,
    };
  } finally {
    db.close();
  }
}

export async function runOffboardingSlackFlagReport(input: {
  /** Optional dashboard roster used only to enrich thread names/emails. */
  dashboardUsers?: OffboardingSlackFlagReportUserInput[];
  roster?: OffboardingReviewRoster;
  refreshArchive?: boolean;
  now?: Date;
  recentWindowDays?: number;
  warnStaleDays?: number;
}): Promise<{
  report: OffboardingSlackFlagReport;
  snapshotsByDashboardRowId: Record<string, OffboardingReviewSlackThreadSnapshot>;
  statusUpdatesByDashboardRowId: Record<string, OffboardingReviewUserStatusRecord>;
}> {
  let refreshedArchive = false;
  let archivePath: string | undefined;

  if (input.refreshArchive !== false) {
    const fetched = await fetchOffboardingReviewSlackArchive();
    archivePath = fetched.sqlitePath;
    refreshedArchive = true;
  }

  const analyzed = await analyzeOffboardingSlackThreadsFromArchive({
    dashboardUsers: input.dashboardUsers,
    sqlitePath: archivePath,
  });

  const report = buildOffboardingSlackFlagReport({
    threads: analyzed.threads,
    excludedOrgDiscussionThreads: analyzed.excludedOrgDiscussionThreads,
    archivePath: analyzed.archivePath,
    archiveUpdatedAtIso: analyzed.archiveUpdatedAtIso,
    refreshedArchive,
    now: input.now,
    recentWindowDays: input.recentWindowDays,
    warnStaleDays: input.warnStaleDays,
  });

  const syncResult =
    input.dashboardUsers && input.dashboardUsers.length > 0
      ? await syncOffboardingDashboardSlackThreadsFromFlagReport({
          report,
          dashboardUsers: input.dashboardUsers,
          roster: input.roster,
        })
      : {
          snapshotsByDashboardRowId: {},
          statusUpdatesByDashboardRowId: {},
        };

  return {
    report,
    snapshotsByDashboardRowId: syncResult.snapshotsByDashboardRowId,
    statusUpdatesByDashboardRowId: syncResult.statusUpdatesByDashboardRowId,
  };
}
