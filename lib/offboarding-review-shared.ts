/** Client-safe types and helpers (no Node/fs/Prisma imports). */

import type { OffboardingSlackReactionFlagSummary } from "@/lib/offboarding-review-slack-reaction-flags";
import type { FleetExpertFirstDraftAhtBucket } from "@/lib/fleet-expert-first-draft-aht";
import type { OffboardingReviewWorkflowStatus } from "@/lib/offboarding-review-workflow-status";

/** Task-writer checks vs QA-provided feedback workflows share the same user roster. */
export type OffboardingReviewDashboardVariant = "task_writers" | "qa_feedback";

export type OffboardingReviewProvidedFeedbackSnapshot = {
  fetchedAtIso: string;
  feedbackCount: number;
  ingestedCount: number;
  missingCount: number;
  approvedCount: number;
  rejectedCount: number;
};

export function offboardingProvidedFeedbackSnapshotFromFetch(input: {
  fetchedAtIso: string | null | undefined;
  feedbackCount?: number | null;
  ingestedCount?: number | null;
  missingCount?: number | null;
  approvedCount?: number | null;
  rejectedCount?: number | null;
}): OffboardingReviewProvidedFeedbackSnapshot | null {
  if (!input.fetchedAtIso?.trim()) return null;
  return {
    fetchedAtIso: input.fetchedAtIso,
    feedbackCount: input.feedbackCount ?? 0,
    ingestedCount: input.ingestedCount ?? 0,
    missingCount: input.missingCount ?? 0,
    approvedCount: input.approvedCount ?? 0,
    rejectedCount: input.rejectedCount ?? 0,
  };
}

export type OffboardingReviewQaFeedbackConflictsSnapshot = {
  status: "not_run" | "completed" | "failed";
  checkedAtIso: string | null;
  caseCount: number;
  casesWithLaterFeedback: number;
  /** Items flagged as possible_gap or likely_conflict. */
  issueCount: number;
  error: string | null;
};

/** LLM review of whether revision-requested QA feedback was incorporated (task writers). */
export type OffboardingReviewFeedbackFollowThroughSnapshot = {
  status: "not_run" | "completed" | "failed";
  checkedAtIso: string | null;
  revisionCount: number;
  ignoredCount: number;
  partialCount: number;
  addressedCount: number;
  taskCount: number;
  /** Flag-import tasks included in the analysis batch. */
  flaggedTaskCount: number;
  error: string | null;
};

/** Optional report for writers flagged for high task rejection rates. */
export type OffboardingReviewHighRejectionSnapshot = {
  status: "not_run" | "completed" | "failed";
  checkedAtIso: string | null;
  taskCount: number;
  classifiedFeedbackCount: number;
  rejectedCount: number;
  approvedCount: number;
  rejectionRatePercent: number | null;
  tasksWithRejectionCount: number;
  flaggedTaskCount: number;
  error: string | null;
};

/** Max QA-reviewed tasks (any lifecycle) for offboarding authenticity analysis / PDF. */
export const OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS = 30;

/** Max tasks for optional Pangram writer authenticity (production-first, then recent). */
export const OFFBOARDING_PANGRAM_WRITER_AUTHENTICITY_MAX_TASKS = 10;

/** @deprecated Standard authenticity used production-only tasks; extended is now the default report. */
export const OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS = 15;

/** Max production tasks scanned for offboarding templating analysis. */
export const OFFBOARDING_TEMPLATING_MAX_TASKS = 50;

/** Max tasks fetched for the high task-rejection optional report (any lifecycle). */
export const OFFBOARDING_HIGH_REJECTION_MAX_TASKS = 50;

/** Max full-task rows in the combined offboarding reports PDF. */
export const OFFBOARDING_COMBINED_REPORT_MAX_TASKS = 40;

/** Minimum Jaccard overlap (percent) for offboarding similarity checks. */
export const OFFBOARDING_SIMILARITY_MIN_JACCARD_PERCENT = 25;

export type OffboardingReviewAuthenticitySnapshot = {
  status: "not_run" | "completed" | "failed";
  checkedAtIso: string | null;
  taskCount: number;
  highRiskCount: number;
  maxAiScore: number | null;
  error: string | null;
};

export type OffboardingReviewSimilaritySnapshot = {
  status: "not_run" | "completed" | "failed";
  checkedAtIso: string | null;
  pairCount: number;
  maxOverlapPercent: number | null;
  comparedTaskCount: number;
  error: string | null;
};

export type OffboardingReviewTemplatingSnapshot = {
  status: "not_run" | "completed" | "failed";
  checkedAtIso: string | null;
  taskCount: number;
  suspectedTaskCount: number;
  templateGroupCount: number;
  maxTemplateGroupSize: number | null;
  maxPairwiseOverlapPercent: number | null;
  error: string | null;
};

export type OffboardingReviewSlackThreadSnapshot = {
  status: "not_run" | "found" | "not_found" | "failed";
  checkedAtIso: string | null;
  threadUrl: string | null;
  threadTs: string | null;
  /** Root thread message time (from Slack `thread_ts`), when known. */
  threadCreatedAtIso: string | null;
  previewText: string | null;
  matchCount: number;
  /** Legend reaction flags detected on the matched thread (from slackdump archive). */
  reactionFlags: OffboardingSlackReactionFlagSummary;
  error: string | null;
};

export type OffboardingReviewResultSnapshot = {
  authenticity: OffboardingReviewAuthenticitySnapshot;
  extendedAuthenticity: OffboardingReviewAuthenticitySnapshot;
  /** Pangram v3 report for task writers (10 production or recent tasks). Default investigate step. */
  pangramWriterAuthenticity: OffboardingReviewAuthenticitySnapshot;
  similarity: OffboardingReviewSimilaritySnapshot;
  templating: OffboardingReviewTemplatingSnapshot;
  slackThread: OffboardingReviewSlackThreadSnapshot;
};

export function offboardingPrimaryAuthenticitySnapshot(
  results: OffboardingReviewResultSnapshot,
): OffboardingReviewAuthenticitySnapshot {
  const authenticity = results.authenticity;
  const extended = results.extendedAuthenticity;
  if (authenticity.status === "not_run" && extended.status !== "not_run") {
    return extended;
  }
  if (extended.status === "not_run") return authenticity;
  const authMs = authenticity.checkedAtIso ? Date.parse(authenticity.checkedAtIso) : 0;
  const extMs = extended.checkedAtIso ? Date.parse(extended.checkedAtIso) : 0;
  return extMs >= authMs ? extended : authenticity;
}

export function offboardingUserHasCachedReportCandidates(
  snapshot: OffboardingReviewResultSnapshot,
): boolean {
  return (
    offboardingPrimaryAuthenticitySnapshot(snapshot).status === "completed" ||
    snapshot.pangramWriterAuthenticity.status === "completed" ||
    snapshot.similarity.status === "completed" ||
    snapshot.templating.status === "completed"
  );
}

export function offboardingUserHasExportableReports(input: {
  userId: string | null;
  promptCount: number;
  results: OffboardingReviewResultSnapshot;
  feedbackFollowThrough?: OffboardingReviewFeedbackFollowThroughSnapshot;
  highRejectionReport?: OffboardingReviewHighRejectionSnapshot;
}): boolean {
  if (!input.userId) return false;
  return (
    offboardingUserHasCachedReportCandidates(input.results) ||
    input.promptCount > 0 ||
    input.feedbackFollowThrough?.status === "completed" ||
    input.highRejectionReport?.status === "completed"
  );
}

export type OffboardingReviewExpertTaskStatsSnapshot = {
  avgCreationTimeSeconds: number | null;
  fetchedAtIso: string | null;
  totalSubmissions: number | null;
  tasksCompleted: number | null;
  acceptanceRate: number | null;
  firstDraftAhtByEnvironment: FleetExpertFirstDraftAhtBucket[];
};

export type { FleetExpertFirstDraftAhtBucket };

export function formatAvgCreationTimePerTask(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

export type OffboardingReviewPerson = {
  id: string;
  csvName: string | null;
  csvEmail: string | null;
  conclusion: string | null;
  source: string | null;
  notes: string | null;
  relevantTaskIds: string[];
  userId: string | null;
  matchedDisplayName: string | null;
  promptCount: number;
  latestPromptCreatedAtIso: string | null;
  expertTaskStats: OffboardingReviewExpertTaskStatsSnapshot;
  /** Latest Fleet "provided feedback" fetch for this user (QA dashboard). */
  providedFeedback: OffboardingReviewProvidedFeedbackSnapshot | null;
  /** LLM conflicts review for later feedback from other QAs (QA dashboard). */
  qaFeedbackConflicts: OffboardingReviewQaFeedbackConflictsSnapshot;
  /** Whether revision-requested QA feedback was addressed on recent tasks (task writers). */
  feedbackFollowThrough: OffboardingReviewFeedbackFollowThroughSnapshot;
  /** QA rejection patterns on the writer's own tasks (default in generate-all for task writers). */
  highRejectionReport: OffboardingReviewHighRejectionSnapshot;
  results: OffboardingReviewResultSnapshot;
  /** True when the row was added from the dashboard (not the source CSV). */
  addedManually?: boolean;
  workflowStatus: OffboardingReviewWorkflowStatus;
  monitoringStartedAtIso: string | null;
  recheckAtIso: string | null;
};

const IGNORES_QA_FEEDBACK_FLAG_RE =
  /repeatedly ignores qa feedback|repeatedly_ignores_qa_feedback/i;

const HIGH_TASK_REJECTION_FLAG_RE =
  /high(?:\s+rate\s+of)?\s+(?:task\s+)?rejection|high_task_rejection(?:_rate)?|high rejection rate on tasks/i;

/** True when senior-review import notes cite the ignores-QA-feedback flag reason. */
export function personFlaggedForIgnoringFeedback(
  person: Pick<OffboardingReviewPerson, "notes" | "source" | "conclusion">,
): boolean {
  const text = [person.notes, person.source, person.conclusion]
    .filter(Boolean)
    .join(" ");
  return IGNORES_QA_FEEDBACK_FLAG_RE.test(text);
}

/** True when roster notes cite a high task-rejection flag reason. */
export function personFlaggedForHighTaskRejectionRate(
  person: Pick<OffboardingReviewPerson, "notes" | "source" | "conclusion">,
): boolean {
  const text = [person.notes, person.source, person.conclusion]
    .filter(Boolean)
    .join(" ");
  return HIGH_TASK_REJECTION_FLAG_RE.test(text);
}

export type OffboardingReviewUserLookupMatch = {
  userId: string;
  displayName: string;
  email: string | null;
  /** Present when the match came from a live Fleet team search rather than users.json. */
  source?: "local" | "fleet";
};

/** Case-insensitive match on CSV name, matched display name, email, or Fleet user id. */
export function offboardingPersonDedupeKey(user: OffboardingReviewPerson): string {
  if (user.userId) return `id:${user.userId.toLowerCase()}`;
  if (user.csvEmail) return `email:${user.csvEmail.toLowerCase()}`;
  return `row:${user.id}`;
}

const FLEET_USER_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function offboardingDisplayNameLooksLikeUserId(
  displayName: string,
  userId: string,
): boolean {
  const trimmed = displayName.trim();
  if (!trimmed) return true;
  if (trimmed.toLowerCase() === userId.toLowerCase()) return true;
  return FLEET_USER_ID_RE.test(trimmed);
}

function pickOffboardingResolvedName(input: {
  userId: string | null;
  current: string | null;
  usersJsonName: string | null;
  fleetName: string | null;
}): string | null {
  const userId = input.userId?.trim() ?? "";
  const candidates = [input.usersJsonName, input.current, input.fleetName];

  for (const candidate of candidates) {
    const trimmed = candidate?.trim() ?? "";
    if (!trimmed) continue;
    if (userId && offboardingDisplayNameLooksLikeUserId(trimmed, userId)) continue;
    return trimmed;
  }

  for (const candidate of candidates) {
    const trimmed = candidate?.trim() ?? "";
    if (trimmed) return trimmed;
  }

  return null;
}

/** Merge Fleet profile cache / users.json onto a dashboard row's visible name and email. */
export function applyOffboardingFleetProfileIdentity(input: {
  userId: string | null;
  csvName: string | null;
  matchedDisplayName: string | null;
  csvEmail: string | null;
  usersJsonFullName?: string | null;
  usersJsonEmail?: string | null;
  fleetProfile?: { fullName: string; email: string | null } | null;
}): {
  csvName: string | null;
  matchedDisplayName: string | null;
  csvEmail: string | null;
} {
  const fleetName = input.fleetProfile?.fullName ?? null;
  const fleetEmail = input.fleetProfile?.email?.trim().toLowerCase() ?? null;
  const usersJsonEmail = input.usersJsonEmail?.trim().toLowerCase() ?? null;

  return {
    csvName: pickOffboardingResolvedName({
      userId: input.userId,
      current: input.csvName,
      usersJsonName: input.usersJsonFullName ?? null,
      fleetName,
    }),
    matchedDisplayName: pickOffboardingResolvedName({
      userId: input.userId,
      current: input.matchedDisplayName,
      usersJsonName: input.usersJsonFullName ?? null,
      fleetName,
    }),
    csvEmail: usersJsonEmail || input.csvEmail?.trim().toLowerCase() || fleetEmail || null,
  };
}

/** Primary label for an offboarding dashboard row (never shows a bare UUID when Fleet name exists). */
export function offboardingReviewPersonLabel(
  user: Pick<OffboardingReviewPerson, "userId" | "matchedDisplayName" | "csvName">,
): string {
  const userId = user.userId?.trim() ?? "";
  const matched = user.matchedDisplayName?.trim() ?? "";
  const csvName = user.csvName?.trim() ?? "";

  if (matched && (!userId || !offboardingDisplayNameLooksLikeUserId(matched, userId))) {
    return matched;
  }
  if (csvName && (!userId || !offboardingDisplayNameLooksLikeUserId(csvName, userId))) {
    return csvName;
  }
  if (matched) return matched;
  if (csvName) return csvName;
  return userId || "Unknown";
}

/** True when a dashboard row has a Fleet user id but is missing a usable name or email. */
export function offboardingUserNeedsFleetProfileResolution(
  user: OffboardingReviewPerson,
): boolean {
  const userId = user.userId?.trim();
  if (!userId) return false;

  const email = user.csvEmail?.trim().toLowerCase() ?? "";
  const displayName = (user.matchedDisplayName ?? user.csvName ?? "").trim();
  const hasEmail = email.length > 0;
  const hasRealName =
    displayName.length > 0 && !offboardingDisplayNameLooksLikeUserId(displayName, userId);

  return !hasEmail || !hasRealName;
}

export function filterOffboardingReviewUsers(
  users: OffboardingReviewPerson[],
  searchQuery: string,
): OffboardingReviewPerson[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return users;
  return users.filter((user) =>
    [
      user.csvName,
      user.matchedDisplayName,
      user.csvEmail,
      user.userId,
      user.conclusion,
      user.source,
      user.notes,
      user.workflowStatus,
    ].some((value) => value?.toLowerCase().includes(q)),
  );
}
