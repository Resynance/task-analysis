import { describe, expect, it } from "vitest";
import { personFlaggedForIgnoringFeedback } from "@/lib/offboarding-review-shared";

describe("personFlaggedForIgnoringFeedback", () => {
  it("matches notes with human-readable reason label", () => {
    expect(
      personFlaggedForIgnoringFeedback({
        notes:
          "Senior review flags import. Reasons: Repeatedly ignores QA feedback.",
        source: null,
        conclusion: null,
      }),
    ).toBe(true);
  });

  it("matches machine reason key in source text", () => {
    expect(
      personFlaggedForIgnoringFeedback({
        notes: null,
        source: "repeatedly_ignores_qa_feedback",
        conclusion: null,
      }),
    ).toBe(true);
  });

  it("returns false when no ignore-feedback signal is present", () => {
    expect(
      personFlaggedForIgnoringFeedback({
        notes: "Routine offboarding review",
        source: "csv",
        conclusion: null,
      }),
    ).toBe(false);
  });
});
