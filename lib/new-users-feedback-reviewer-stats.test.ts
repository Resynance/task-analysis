import { describe, expect, it } from "vitest";
import { buildNewUsersFeedbackReviewerStats } from "./new-users-feedback-reviewer-stats";
import type { NewUsersFeedbackItem } from "./new-users-feedback-report-types";

function item(
  id: string,
  reviewerLabel: string,
  qaOutcome: NewUsersFeedbackItem["qaOutcome"],
  body: string,
): NewUsersFeedbackItem {
  return {
    id,
    feedbackBody: body,
    createdAtIso: "2026-05-01T00:00:00.000Z",
    sourceCreatedAtIso: null,
    writerEmail: "w@example.com",
    writerName: "Writer",
    writerUserKey: null,
    writerEncodedUserKey: null,
    writerDaysSinceJoin: 3,
    reviewerLabel,
    taskKey: id,
    promptId: "p1",
    projectKey: "tryouts",
    envKey: null,
    lifecycleStatus: "staging",
    promptScore: null,
    qaOutcome,
    rejectionReasonLabel: null,
    promptQualityRating: null,
  };
}

describe("buildNewUsersFeedbackReviewerStats", () => {
  it("aggregates by reviewer and suggests coaching vs exemplary", () => {
    const items = [
      ...Array.from({ length: 4 }, (_, i) =>
        item(`a${i}`, "Alice QA", "rejected", "No."),
      ),
      ...Array.from({ length: 4 }, (_, i) =>
        item(
          `b${i}`,
          "Bob QA",
          "approved",
          "Strong work. Fix the rubric alignment on step 2 and resubmit.",
        ),
      ),
    ];

    const stats = buildNewUsersFeedbackReviewerStats(items);
    expect(stats.reviewers).toHaveLength(2);
    expect(stats.suggestedForCoaching[0]?.reviewerLabel).toBe("Alice QA");
    expect(stats.suggestedExemplary[0]?.reviewerLabel).toBe("Bob QA");
  });
});
