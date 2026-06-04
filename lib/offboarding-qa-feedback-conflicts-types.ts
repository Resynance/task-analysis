/** Client-safe types for QA provided-feedback conflict review. */

import type { FleetRecentTaskTimelineEntry } from "@/lib/fleet-recent-task-timeline";

/** Max tasks returned — only those with later feedback from another reviewer. */
export const QA_FEEDBACK_CONFLICTS_LIMIT = 5;

/** Page size when scanning Fleet provided-feedback history. */
export const QA_FEEDBACK_CONFLICTS_SCAN_PAGE_SIZE = 50;

/** Max pages to scan before giving up (50 × 20 = 1000 rows). */
export const QA_FEEDBACK_CONFLICTS_MAX_SCAN_PAGES = 20;

export type QaFeedbackConflictLaterEntry = {
  feedbackId: number;
  createdAt: string | null;
  createdBy: string | null;
  reviewerDisplayName: string | null;
  isPositive: boolean;
  isAdmin: boolean;
  isSystem: boolean;
  feedbackContent: string | null;
  rejectionReasonLabel: string | null;
  promptQualityRating: string | null;
};

export type QaFeedbackConflictCase = {
  taskId: string;
  taskKey: string;
  taskLifecycleStatus: string | null;
  projectName: string | null;
  subjectFeedbackId: number;
  subjectCreatedAt: string | null;
  subjectIsPositive: boolean;
  subjectFeedbackContent: string | null;
  subjectRejectionReasonLabel: string | null;
  subjectPromptQualityRating: string | null;
  laterFeedback: QaFeedbackConflictLaterEntry[];
  hasLaterFeedback: boolean;
  timeline: FleetRecentTaskTimelineEntry[];
};

export type QaFeedbackConflictsFetchResult = {
  userId: string;
  displayName: string | null;
  email: string | null;
  fetchedAtIso: string;
  teamId: string | null;
  fleetExpertUrl: string;
  caseCount: number;
  casesWithLaterFeedback: number;
  cases: QaFeedbackConflictCase[];
};

export type QaFeedbackConflictIssueKind =
  | "no_issue"
  | "possible_gap"
  | "likely_conflict"
  | "unclear"
  | "not_applicable";

export type QaFeedbackConflictItemAnalysis = {
  subjectFeedbackId: number;
  taskKey: string;
  issueKind: QaFeedbackConflictIssueKind;
  rationale: string;
};

export type QaFeedbackConflictsAnalysisResult = {
  overallSummary: string;
  items: QaFeedbackConflictItemAnalysis[];
  patterns?: string[];
};

export type QaFeedbackConflictsAnalysisResponse = {
  generatedAtIso: string;
  model: string;
  provider: "openrouter" | "lmstudio" | "remote_api";
  caseCount: number;
  casesWithLaterFeedback: number;
  analysis: QaFeedbackConflictsAnalysisResult;
};

export function qaFeedbackConflictIssueLabel(kind: QaFeedbackConflictIssueKind): string {
  switch (kind) {
    case "no_issue":
      return "No issue found";
    case "possible_gap":
      return "Possible gap";
    case "likely_conflict":
      return "Likely conflict";
    case "unclear":
      return "Unclear";
    case "not_applicable":
      return "Not applicable";
  }
}
