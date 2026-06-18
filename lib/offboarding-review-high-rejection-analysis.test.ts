import { describe, expect, it } from "vitest";
import { selectTasksForHighRejectionAnalysis } from "@/lib/offboarding-review-high-rejection-analysis";
import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";

function task(id: string, rejected: number): FleetRecentTaskSummary {
  const timeline = Array.from({ length: rejected }, (_, index) => ({
    kind: "feedback" as const,
    id: index + 1,
    createdAt: "2026-01-01T00:00:00Z",
    feedbackContent: "revise",
    isPositive: false,
    isAdmin: false,
    isSystem: false,
    createdBy: "qa",
    rejectionReasonLabel: "Prompt is unclear or ambiguous",
    promptQualityRating: null,
    attemptedActions: null,
    taskFeedbackDetail: null,
    generalFeedback: null,
  }));

  return {
    id,
    key: id,
    taskLifecycleStatus: "production",
    taskModality: null,
    createdAt: "2026-01-01T00:00:00Z",
    envKey: "quickbooks",
    projectName: "Fleet",
    projectKey: "fleet",
    currentVersionNo: 1,
    versionCount: 1,
    feedbackCount: rejected,
    timeline,
  };
}

describe("selectTasksForHighRejectionAnalysis", () => {
  it("prioritizes tasks with more rejections and caps at maxTasks", () => {
    const tasks = [
      task("low", 1),
      task("high", 4),
      task("mid", 2),
      task("none", 0),
    ];

    expect(selectTasksForHighRejectionAnalysis(tasks, 3).map((row) => row.id)).toEqual([
      "high",
      "mid",
      "low",
    ]);
  });
});
