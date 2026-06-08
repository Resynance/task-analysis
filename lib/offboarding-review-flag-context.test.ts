import { describe, expect, it } from "vitest";
import { offboardingReviewFlagContextFromPerson } from "@/lib/offboarding-review-flag-context";

describe("offboardingReviewFlagContextFromPerson", () => {
  it("parses senior review import notes and task ids", () => {
    const context = offboardingReviewFlagContextFromPerson({
      notes:
        "Senior review flags import: 2 flags (pending). Reasons: AI generated; Possible duplicate. Flagged tasks: TASK-foo, TASK-bar. Snapshot 2026-06-01.",
      source: "Manual",
      conclusion: null,
      relevantTaskIds: ["TASK-foo", "TASK-bar"],
    });

    expect(context.reason).toBe("AI generated; Possible duplicate");
    expect(context.flaggedTaskIds).toEqual(["TASK-foo", "TASK-bar"]);
  });

  it("falls back to conclusion and machine source keys", () => {
    expect(
      offboardingReviewFlagContextFromPerson({
        notes: null,
        source: "ai_generated",
        conclusion: null,
        relevantTaskIds: ["TASK-1"],
      }).reason,
    ).toBe("AI generated");

    expect(
      offboardingReviewFlagContextFromPerson({
        notes: null,
        source: "csv",
        conclusion: "Repeatedly ignores QA feedback",
        relevantTaskIds: [],
      }).reason,
    ).toBe("Repeatedly ignores QA feedback");
  });
});
