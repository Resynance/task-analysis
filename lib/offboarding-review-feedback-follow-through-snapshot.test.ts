import { describe, expect, it } from "vitest";
import {
  emptyOffboardingFeedbackFollowThroughSnapshot,
  feedbackFollowThroughSummaryText,
  offboardingFeedbackFollowThroughSnapshotFromAnalysis,
} from "@/lib/offboarding-review-feedback-follow-through-snapshot";
import type { RecentTaskFeedbackAnalysisResponse } from "@/lib/offboarding-recent-tasks-feedback-analysis-types";

function analysisFixture(
  overrides: Partial<RecentTaskFeedbackAnalysisResponse> = {},
): RecentTaskFeedbackAnalysisResponse {
  return {
    generatedAtIso: "2026-05-01T12:00:00.000Z",
    model: "test-model",
    provider: "openrouter",
    taskCount: 2,
    revisionFeedbackCount: 3,
    analysis: {
      overallSummary: "Mixed follow-through.",
      tasks: [
        {
          taskKey: "TASK-1",
          taskSummary: "Task one",
          items: [
            { feedbackId: 1, verdict: "ignored_or_missed", rationale: "Missed fix" },
            { feedbackId: 2, verdict: "partially_addressed", rationale: "Partial" },
          ],
        },
        {
          taskKey: "TASK-2",
          taskSummary: "Task two",
          items: [{ feedbackId: 3, verdict: "addressed", rationale: "Fixed" }],
        },
      ],
    },
    ...overrides,
  };
}

describe("offboardingFeedbackFollowThroughSnapshotFromAnalysis", () => {
  it("returns empty snapshot when analysis is null", () => {
    expect(offboardingFeedbackFollowThroughSnapshotFromAnalysis(null)).toEqual(
      emptyOffboardingFeedbackFollowThroughSnapshot(),
    );
  });

  it("counts verdicts and preserves flagged task count", () => {
    const snapshot = offboardingFeedbackFollowThroughSnapshotFromAnalysis(
      analysisFixture(),
      { flaggedTaskCount: 2 },
    );
    expect(snapshot).toMatchObject({
      status: "completed",
      checkedAtIso: "2026-05-01T12:00:00.000Z",
      revisionCount: 3,
      ignoredCount: 1,
      partialCount: 1,
      addressedCount: 1,
      taskCount: 2,
      flaggedTaskCount: 2,
      error: null,
    });
  });
});

describe("feedbackFollowThroughSummaryText", () => {
  it("summarizes completed analysis", () => {
    const snapshot = offboardingFeedbackFollowThroughSnapshotFromAnalysis(
      analysisFixture(),
    );
    expect(feedbackFollowThroughSummaryText(snapshot)).toBe(
      "1 ignored, 1 partial, 1 addressed · 3 revisions",
    );
  });

  it("handles not_run and failed states", () => {
    expect(
      feedbackFollowThroughSummaryText(emptyOffboardingFeedbackFollowThroughSnapshot()),
    ).toBe("Not run");
    expect(
      feedbackFollowThroughSummaryText({
        ...emptyOffboardingFeedbackFollowThroughSnapshot(),
        status: "failed",
        error: "LLM unavailable",
      }),
    ).toBe("Failed: LLM unavailable");
  });
});
