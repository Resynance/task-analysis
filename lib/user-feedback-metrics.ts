import { getFeedbackQaOutcome } from "@/lib/feedback-qa-outcome";

export type UserFeedbackMetricsSnapshot = {
  /** Feedback records this user created (matched via createdBy* on import). */
  reviewCount: number;
  qaApproved: number;
  qaRejected: number;
  qaUnknown: number;
  /** Share of classified reviews they wrote that were rejections. */
  qaRejectionPercent: number | null;
};

function classifiedRejectionPercent(
  approved: number,
  rejected: number,
): number | null {
  const classified = approved + rejected;
  if (classified === 0) return null;
  return Math.round((rejected / classified) * 1000) / 10;
}

/**
 * QA outcomes for feedback records attributed to this user as creator — not QA on their authored tasks.
 */
export function computeUserFeedbackMetrics(
  createdFeedback: Array<{ extra: unknown }>,
): UserFeedbackMetricsSnapshot {
  let approved = 0;
  let rejected = 0;
  let unknown = 0;
  for (const row of createdFeedback) {
    const outcome = getFeedbackQaOutcome(row.extra);
    if (outcome === "approved") approved += 1;
    else if (outcome === "rejected") rejected += 1;
    else unknown += 1;
  }
  return {
    reviewCount: createdFeedback.length,
    qaApproved: approved,
    qaRejected: rejected,
    qaUnknown: unknown,
    qaRejectionPercent: classifiedRejectionPercent(approved, rejected),
  };
}
