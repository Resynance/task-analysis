/** Client-safe types and helpers (no Node/fs/Prisma imports). */

import type { OffboardingReviewWorkflowStatus } from "@/lib/offboarding-review-workflow-status";

/** Max production tasks per user in offboarding authenticity analysis / PDF. */
export const OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS = 15;

/** Max production tasks scanned for offboarding templating analysis. */
export const OFFBOARDING_TEMPLATING_MAX_TASKS = 50;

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
  previewText: string | null;
  matchCount: number;
  error: string | null;
};

export type OffboardingReviewResultSnapshot = {
  authenticity: OffboardingReviewAuthenticitySnapshot;
  similarity: OffboardingReviewSimilaritySnapshot;
  templating: OffboardingReviewTemplatingSnapshot;
  slackThread: OffboardingReviewSlackThreadSnapshot;
};

export function offboardingUserHasCachedReportCandidates(
  snapshot: OffboardingReviewResultSnapshot,
): boolean {
  return (
    snapshot.authenticity.status === "completed" ||
    snapshot.similarity.status === "completed" ||
    snapshot.templating.status === "completed"
  );
}

export function offboardingUserHasExportableReports(input: {
  userId: string | null;
  promptCount: number;
  results: OffboardingReviewResultSnapshot;
}): boolean {
  if (!input.userId) return false;
  return offboardingUserHasCachedReportCandidates(input.results) || input.promptCount > 0;
}

export type OffboardingReviewExpertTaskStatsSnapshot = {
  avgCreationTimeSeconds: number | null;
  fetchedAtIso: string | null;
  totalSubmissions: number | null;
  tasksCompleted: number | null;
  acceptanceRate: number | null;
};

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
  results: OffboardingReviewResultSnapshot;
  /** True when the row was added from the dashboard (not the source CSV). */
  addedManually?: boolean;
  workflowStatus: OffboardingReviewWorkflowStatus;
  monitoringStartedAtIso: string | null;
  recheckAtIso: string | null;
};

export type OffboardingReviewUserLookupMatch = {
  userId: string;
  displayName: string;
  email: string | null;
};

/** Case-insensitive match on CSV name, matched display name, email, or Fleet user id. */
export function offboardingPersonDedupeKey(user: OffboardingReviewPerson): string {
  if (user.userId) return `id:${user.userId.toLowerCase()}`;
  if (user.csvEmail) return `email:${user.csvEmail.toLowerCase()}`;
  return `row:${user.id}`;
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
