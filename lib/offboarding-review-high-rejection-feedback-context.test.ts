import { describe, expect, it } from "vitest";
import { rejectionContextWithoutStructuredReason } from "@/lib/offboarding-review-high-rejection-feedback-context";

describe("rejectionContextWithoutStructuredReason", () => {
  it("uses prompt quality rating and feedback excerpt when no structured reason", () => {
    expect(
      rejectionContextWithoutStructuredReason({
        promptQualityRating: "bottom_10",
        feedbackContent: "Please tighten the verifier preconditions.",
        taskFeedbackDetail: null,
        generalFeedback: null,
        attemptedActions: null,
      }),
    ).toEqual({
      promptQualityRating: "bottom_10",
      feedbackExcerpt: "Please tighten the verifier preconditions.",
      displaySummary:
        "Quality rating: bottom_10 · Please tighten the verifier preconditions.",
    });
  });

  it("falls back to task_feedback and general_feedback fields", () => {
    expect(
      rejectionContextWithoutStructuredReason({
        promptQualityRating: null,
        feedbackContent: null,
        taskFeedbackDetail: "Verifier mismatch on step 2.",
        generalFeedback: "ignored",
        attemptedActions: null,
      }).feedbackExcerpt,
    ).toBe("Verifier mismatch on step 2.");
  });

  it("returns a placeholder when no context is available", () => {
    expect(
      rejectionContextWithoutStructuredReason({
        promptQualityRating: null,
        feedbackContent: null,
        taskFeedbackDetail: null,
        generalFeedback: null,
        attemptedActions: null,
      }).displaySummary,
    ).toBe("Revision requested (no structured reason or feedback text recorded)");
  });
});
