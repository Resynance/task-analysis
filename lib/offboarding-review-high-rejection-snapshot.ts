import type { OffboardingHighRejectionReport } from "@/lib/offboarding-review-high-rejection-types";
import type { OffboardingReviewHighRejectionSnapshot } from "@/lib/offboarding-review-shared";

export function emptyOffboardingHighRejectionSnapshot(): OffboardingReviewHighRejectionSnapshot {
  return {
    status: "not_run",
    checkedAtIso: null,
    taskCount: 0,
    classifiedFeedbackCount: 0,
    rejectedCount: 0,
    approvedCount: 0,
    rejectionRatePercent: null,
    tasksWithRejectionCount: 0,
    flaggedTaskCount: 0,
    error: null,
  };
}

export function offboardingHighRejectionSnapshotFromReport(
  report: OffboardingHighRejectionReport | null,
): OffboardingReviewHighRejectionSnapshot {
  if (!report) return emptyOffboardingHighRejectionSnapshot();
  const metrics = report.metrics;
  return {
    status: "completed",
    checkedAtIso: report.generatedAtIso,
    taskCount: metrics.taskCount,
    classifiedFeedbackCount: metrics.classifiedFeedbackCount,
    rejectedCount: metrics.rejectedCount,
    approvedCount: metrics.approvedCount,
    rejectionRatePercent: metrics.rejectionRatePercent,
    tasksWithRejectionCount: metrics.tasksWithRejectionCount,
    flaggedTaskCount: report.flaggedTaskCount,
    error: null,
  };
}

export function failedOffboardingHighRejectionSnapshot(
  error: string,
): OffboardingReviewHighRejectionSnapshot {
  return {
    ...emptyOffboardingHighRejectionSnapshot(),
    status: "failed",
    checkedAtIso: new Date().toISOString(),
    error,
  };
}

export function highRejectionSummaryText(
  snapshot: OffboardingReviewHighRejectionSnapshot,
): string {
  if (snapshot.status === "not_run") return "Not run";
  if (snapshot.status === "failed") {
    return snapshot.error ? `Failed: ${snapshot.error}` : "Failed";
  }
  if (snapshot.classifiedFeedbackCount === 0) {
    return `No classified QA reviews (${snapshot.taskCount} task${
      snapshot.taskCount === 1 ? "" : "s"
    })`;
  }
  const rate =
    snapshot.rejectionRatePercent != null
      ? `${snapshot.rejectionRatePercent}% rejection`
      : "Rejection rate n/a";
  return `${rate} · ${snapshot.rejectedCount}/${snapshot.classifiedFeedbackCount} QA reviews · ${snapshot.tasksWithRejectionCount}/${snapshot.taskCount} tasks had revisions`;
}
