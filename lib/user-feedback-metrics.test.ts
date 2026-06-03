import { describe, expect, it } from "vitest";
import { computeUserFeedbackMetrics } from "@/lib/user-feedback-metrics";

describe("computeUserFeedbackMetrics", () => {
  it("aggregates QA outcomes on feedback records the user created", () => {
    const snapshot = computeUserFeedbackMetrics([
      { extra: { is_positive: true } },
      { extra: { is_positive: false } },
      { extra: { rejection_reason_label: "Unclear or ambiguous" } },
      { extra: {} },
    ]);

    expect(snapshot.reviewCount).toBe(4);
    expect(snapshot.qaApproved).toBe(1);
    expect(snapshot.qaRejected).toBe(2);
    expect(snapshot.qaUnknown).toBe(1);
    expect(snapshot.qaRejectionPercent).toBe(66.7);
  });

  it("returns null rejection rate when there are no classified outcomes", () => {
    const snapshot = computeUserFeedbackMetrics([{ extra: {} }]);
    expect(snapshot.qaRejectionPercent).toBeNull();
  });
});
