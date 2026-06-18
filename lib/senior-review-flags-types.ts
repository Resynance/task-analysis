/** Client-safe types for Fleet senior-review QA task flags. */

export type SeniorReviewFlagStatus = "pending" | "confirmed" | "dismissed";

export type SeniorReviewFlagReason =
  | "ai_generated"
  | "repeatedly_ignores_qa_feedback"
  | "high_task_rejection_rate"
  | "poor_feedback_from_previous_qa"
  | "possible_duplicate"
  | "other"
  | string;

export type SeniorReviewFlagPerson = {
  id: string | null;
  fullName: string | null;
  email: string | null;
};

export type SeniorReviewFlagTask = {
  id: string;
  key: string | null;
  lifecycleStatus: string | null;
  projectName: string | null;
  projectKey: string | null;
  envKey: string | null;
  promptPreview: string | null;
  creator: SeniorReviewFlagPerson;
};

export type SeniorReviewFlagRow = {
  id: string;
  taskId: string;
  status: SeniorReviewFlagStatus;
  reason: SeniorReviewFlagReason;
  reasonLabel: string;
  note: string | null;
  resolution: string | null;
  resolutionNote: string | null;
  createdAtIso: string;
  resolvedAtIso: string | null;
  flagger: SeniorReviewFlagPerson;
  resolver: SeniorReviewFlagPerson | null;
  task: SeniorReviewFlagTask;
};

export type SeniorReviewFlagsBucket = {
  flags: SeniorReviewFlagRow[];
  totalCount: number;
};

export type SeniorReviewFlagsSnapshot = {
  fetchedAtIso: string;
  source: string | null;
  teamIds: string[];
  pending: SeniorReviewFlagsBucket;
  confirmed: SeniorReviewFlagsBucket;
  dismissed: SeniorReviewFlagsBucket;
};

export const SENIOR_REVIEW_FLEET_COOKIE_STORAGE_KEY =
  "senior-review-flags-fleet-cookie";

export type SeniorReviewFlagsOffboardingImportRow = {
  userId: string;
  displayName: string;
  email: string | null;
  flagCount: number;
  relevantTaskIds: string[];
};

export type SeniorReviewFlagsOffboardingImportSkipped = {
  fullName: string | null;
  email: string | null;
  creatorId: string | null;
  flagCount: number;
  reason: "not_in_users_json" | "no_creator_identity";
};

export type SeniorReviewFlagsOffboardingImportResult = {
  imported: SeniorReviewFlagsOffboardingImportRow[];
  alreadyOnDashboard: SeniorReviewFlagsOffboardingImportRow[];
  skipped: SeniorReviewFlagsOffboardingImportSkipped[];
};

export type SeniorReviewFlagsOffboardingRoster = "task_writers" | "qa_feedback";

export type SeniorReviewFlagsOffboardingPresenceSlice = {
  userIds: string[];
  emails: string[];
};

export type SeniorReviewFlagsOffboardingTasksFetch =
  | {
      ok: true;
      taskCount: number;
      ingestedCount: number;
      missingCount: number;
      fetchedAtIso: string;
      ingestMessage: string;
      expertTaskStatsError: string | null;
    }
  | { ok: false; error: string };

export type SeniorReviewFlagsOffboardingImportSingleResult =
  | {
      kind: "imported";
      row: SeniorReviewFlagsOffboardingImportRow;
      roster: SeniorReviewFlagsOffboardingRoster;
      tasksFetch?: SeniorReviewFlagsOffboardingTasksFetch | null;
    }
  | {
      kind: "already_on_dashboard";
      row: SeniorReviewFlagsOffboardingImportRow;
      roster: SeniorReviewFlagsOffboardingRoster;
    }
  | {
      kind: "not_in_users_json";
      skipped: SeniorReviewFlagsOffboardingImportSkipped;
    }
  | { kind: "no_creator_identity" };

/** Per-roster membership on offboarding dashboards (independent user lists). */
export type SeniorReviewFlagsOffboardingPresence = {
  task_writers: SeniorReviewFlagsOffboardingPresenceSlice;
  qa_feedback: SeniorReviewFlagsOffboardingPresenceSlice;
};

export type SeniorReviewFlagWriterAggregate = {
  creatorId: string | null;
  fullName: string | null;
  email: string | null;
  flagCount: number;
  statuses: SeniorReviewFlagStatus[];
  reasonLabels: string[];
  taskKeys: string[];
  /** Task keys/ids from flagged tasks (for offboarding relevant_task_ids). */
  relevantTaskIds: string[];
};

export type SeniorReviewFlagImportRole = "task_author" | "qa_flagger";

export type SeniorReviewFlagFleetFeedbackCache = {
  feedbackCount: number;
  fetchedAtIso: string;
};

export type SeniorReviewFlagFlaggerAggregate = {
  flaggerId: string | null;
  fullName: string | null;
  email: string | null;
  flagCount: number;
  pendingCount: number;
  confirmedCount: number;
  dismissedCount: number;
  /** Fleet QA feedback count (Get my feedback), null until fetched. */
  feedbackCount: number | null;
  feedbackFetchedAtIso: string | null;
  /** Flags ÷ Fleet feedback count, null when feedback is unknown or zero. */
  flagRatePercent: number | null;
};

export type SeniorReviewFlagFlaggerSortColumn =
  | "flagger"
  | "flagCount"
  | "pendingCount"
  | "confirmedCount"
  | "dismissedCount"
  | "feedbackCount"
  | "flagRatePercent";

export type SeniorReviewFlagSortDirection = "asc" | "desc";
