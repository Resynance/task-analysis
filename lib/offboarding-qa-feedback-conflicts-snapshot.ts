import type { QaFeedbackConflictsAnalysisResponse } from "@/lib/offboarding-qa-feedback-conflicts-types";
import type { OffboardingReviewQaFeedbackConflictsSnapshot } from "@/lib/offboarding-review-shared";

export function emptyOffboardingQaFeedbackConflictsSnapshot(): OffboardingReviewQaFeedbackConflictsSnapshot {
  return {
    status: "not_run",
    checkedAtIso: null,
    caseCount: 0,
    casesWithLaterFeedback: 0,
    issueCount: 0,
    error: null,
  };
}

export function offboardingQaFeedbackConflictsSnapshotFromAnalysis(
  analysis: QaFeedbackConflictsAnalysisResponse | null,
): OffboardingReviewQaFeedbackConflictsSnapshot {
  if (!analysis) return emptyOffboardingQaFeedbackConflictsSnapshot();

  const issueCount = analysis.analysis.items.filter(
    (item) => item.issueKind === "possible_gap" || item.issueKind === "likely_conflict",
  ).length;

  return {
    status: "completed",
    checkedAtIso: analysis.generatedAtIso,
    caseCount: analysis.caseCount,
    casesWithLaterFeedback: analysis.casesWithLaterFeedback,
    issueCount,
    error: null,
  };
}

export function buildEmptyQaFeedbackConflictsAnalysis(): QaFeedbackConflictsAnalysisResponse {
  const generatedAtIso = new Date().toISOString();
  return {
    generatedAtIso,
    model: "n/a",
    provider: "openrouter",
    caseCount: 0,
    casesWithLaterFeedback: 0,
    analysis: {
      overallSummary:
        "No tasks found where another QA reviewer left feedback after this reviewer.",
      items: [],
    },
  };
}
