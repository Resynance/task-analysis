import { describe, expect, it } from "vitest";
import { formatPodQaFeedbackOutcomeSummary } from "@/lib/mentorship-metrics";

describe("mentorship QA review language", () => {
  it("describes rejections as iteration outcomes, not rejected feedback", () => {
    const summary = formatPodQaFeedbackOutcomeSummary({
      feedbackCount: 10,
      qaFeedbackApproved: 4,
      qaFeedbackRejected: 6,
      qaFeedbackUnclassified: 0,
      qaRejectionRatePercent: 60,
    });
    expect(summary).toContain("iteration rejection");
    expect(summary).toContain("iteration approval");
    expect(summary).not.toContain("feedback rejected");
  });

  it("notes expected zero QA access for mentees without reviews", () => {
    expect(formatPodQaFeedbackOutcomeSummary({
      feedbackCount: 0,
      qaFeedbackApproved: 0,
      qaFeedbackRejected: 0,
      qaFeedbackUnclassified: 0,
      qaRejectionRatePercent: null,
    })).toContain("lack QA access");
  });
});
