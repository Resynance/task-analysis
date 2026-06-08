import type { RecentTaskFeedbackAnalysisResponse } from "@/lib/offboarding-recent-tasks-feedback-analysis-types";
import type { OffboardingReviewFeedbackFollowThroughSnapshot } from "@/lib/offboarding-review-shared";

export function emptyOffboardingFeedbackFollowThroughSnapshot(): OffboardingReviewFeedbackFollowThroughSnapshot {
  return {
    status: "not_run",
    checkedAtIso: null,
    revisionCount: 0,
    ignoredCount: 0,
    partialCount: 0,
    addressedCount: 0,
    taskCount: 0,
    flaggedTaskCount: 0,
    error: null,
  };
}

function countVerdicts(analysis: RecentTaskFeedbackAnalysisResponse): {
  ignoredCount: number;
  partialCount: number;
  addressedCount: number;
} {
  let ignoredCount = 0;
  let partialCount = 0;
  let addressedCount = 0;
  for (const task of analysis.analysis.tasks) {
    for (const item of task.items) {
      if (item.verdict === "ignored_or_missed") ignoredCount += 1;
      else if (item.verdict === "partially_addressed") partialCount += 1;
      else if (item.verdict === "addressed") addressedCount += 1;
    }
  }
  return { ignoredCount, partialCount, addressedCount };
}

export function offboardingFeedbackFollowThroughSnapshotFromAnalysis(
  analysis: RecentTaskFeedbackAnalysisResponse | null,
  input?: { flaggedTaskCount?: number },
): OffboardingReviewFeedbackFollowThroughSnapshot {
  if (!analysis) return emptyOffboardingFeedbackFollowThroughSnapshot();
  const counts = countVerdicts(analysis);
  return {
    status: "completed",
    checkedAtIso: analysis.generatedAtIso,
    revisionCount: analysis.revisionFeedbackCount,
    ignoredCount: counts.ignoredCount,
    partialCount: counts.partialCount,
    addressedCount: counts.addressedCount,
    taskCount: analysis.taskCount,
    flaggedTaskCount: input?.flaggedTaskCount ?? 0,
    error: null,
  };
}

export function failedOffboardingFeedbackFollowThroughSnapshot(
  error: string,
): OffboardingReviewFeedbackFollowThroughSnapshot {
  return {
    ...emptyOffboardingFeedbackFollowThroughSnapshot(),
    status: "failed",
    checkedAtIso: new Date().toISOString(),
    error,
  };
}

export function feedbackFollowThroughSummaryText(
  snapshot: OffboardingReviewFeedbackFollowThroughSnapshot,
): string {
  if (snapshot.status === "not_run") return "Not run";
  if (snapshot.status === "failed") {
    return snapshot.error ? `Failed: ${snapshot.error}` : "Failed";
  }
  if (snapshot.revisionCount === 0) return "No revision feedback to review";
  const parts: string[] = [];
  if (snapshot.ignoredCount > 0) {
    parts.push(
      `${snapshot.ignoredCount} ignored${snapshot.ignoredCount === 1 ? "" : ""}`,
    );
  }
  if (snapshot.partialCount > 0) {
    parts.push(`${snapshot.partialCount} partial`);
  }
  if (snapshot.addressedCount > 0) {
    parts.push(`${snapshot.addressedCount} addressed`);
  }
  if (parts.length === 0) {
    return `${snapshot.revisionCount} revision${snapshot.revisionCount === 1 ? "" : "s"} reviewed`;
  }
  return `${parts.join(", ")} · ${snapshot.revisionCount} revision${
    snapshot.revisionCount === 1 ? "" : "s"
  }`;
}
