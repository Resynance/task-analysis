import type { OffboardingSlackThreadAnalysis } from "@/lib/offboarding-review-slack-thread-analysis";
import type { OffboardingSlackThreadSearchInput } from "@/lib/offboarding-review-slack-thread-search";
import type { OffboardingReviewWorkflowStatus } from "@/lib/offboarding-review-workflow-status";

/** Client-safe types for the Slack flag report (no Node/sqlite imports). */

export const OFFBOARDING_SLACK_FLAG_REPORT_RECENT_DAYS = 7;
export const OFFBOARDING_SLACK_FLAG_REPORT_WARN_STALE_DAYS = 14;

export type OffboardingSlackFlagReportCategory =
  | "offboard_action_completed"
  | "warn_stale_no_follow_up"
  | "warn_applied"
  | "no_tags_after_7_days"
  | "remaining";

export const OFFBOARDING_SLACK_FLAG_REPORT_CATEGORY_ORDER: readonly OffboardingSlackFlagReportCategory[] =
  [
    "offboard_action_completed",
    "warn_stale_no_follow_up",
    "warn_applied",
    "no_tags_after_7_days",
    "remaining",
  ];

export const OFFBOARDING_SLACK_FLAG_REPORT_CATEGORY_LABELS: Record<
  OffboardingSlackFlagReportCategory,
  string
> = {
  offboard_action_completed: "Offboard + action completed (past 7 days)",
  warn_stale_no_follow_up: "Warn 14+ days without follow-up",
  warn_applied: "Warn applied (past 7 days)",
  no_tags_after_7_days: "No reaction tags after 7 days",
  remaining: "Remaining threads",
};

export type OffboardingSlackFlagReportUserInput = OffboardingSlackThreadSearchInput & {
  id: string;
  userId: string | null;
  workflowStatus?: OffboardingReviewWorkflowStatus;
};

export type OffboardingSlackFlagReportEntry = {
  threadTs: string;
  userId: string | null;
  /** Dashboard row when linked; null when the thread is Slack-only. */
  dashboardRowId: string | null;
  displayName: string;
  email: string | null;
  category: OffboardingSlackFlagReportCategory;
  thread: OffboardingSlackThreadAnalysis;
  threadCreatedAtIso: string | null;
  flagSummaryText: string | null;
  notes: string | null;
};

export type OffboardingSlackFlagReport = {
  generatedAtIso: string;
  channelName: string;
  /** Slack channel threads are the authoritative list for this report. */
  sourceOfTruth: "slack";
  /** Worker-review threads included in this report. */
  totalThreads: number;
  /** Org/process discussion threads excluded from this report. */
  excludedOrgDiscussionThreads: number;
  linkedDashboardUsers: number;
  archivePath: string;
  archiveUpdatedAtIso: string | null;
  refreshedArchive: boolean;
  recentWindowDays: number;
  warnStaleDays: number;
  windowStartIso: string;
  windowEndIso: string;
  categories: Record<
    OffboardingSlackFlagReportCategory,
    OffboardingSlackFlagReportEntry[]
  >;
};
