import { describe, expect, it } from "vitest";
import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";
import {
  countRevisionFeedbackInTasks,
  formatRecentTasksForFeedbackAnalysis,
} from "@/lib/offboarding-recent-tasks-feedback-analysis";
import { recentTaskFeedbackVerdictLabel } from "@/lib/offboarding-recent-tasks-feedback-analysis-types";

function sampleTask(overrides: Partial<FleetRecentTaskSummary> = {}): FleetRecentTaskSummary {
  return {
    id: "task-1",
    key: "TASK-1",
    taskLifecycleStatus: "production",
    taskModality: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    envKey: "demo",
    projectName: "Demo Project",
    projectKey: "demo",
    currentVersionNo: 2,
    versionCount: 2,
    feedbackCount: 1,
    timeline: [
      {
        kind: "version",
        versionId: "v1",
        versionNo: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        envKey: "demo",
        prompt: "First prompt draft",
        metadata: null,
      },
      {
        kind: "feedback",
        id: 42,
        createdAt: "2026-01-02T00:00:00.000Z",
        feedbackContent: "Clarify the expected output format.",
        isPositive: false,
        isAdmin: false,
        isSystem: false,
        createdBy: "qa-1",
        rejectionReasonLabel: "Ambiguity",
        promptQualityRating: null,
      },
      {
        kind: "version",
        versionId: "v2",
        versionNo: 2,
        createdAt: "2026-01-03T00:00:00.000Z",
        envKey: "demo",
        prompt: "Revised prompt with explicit output format",
        metadata: null,
      },
    ],
    ...overrides,
  };
}

describe("offboarding recent tasks feedback analysis", () => {
  it("counts revision-requested feedback only", () => {
    const tasks = [
      sampleTask(),
      sampleTask({
        id: "task-2",
        timeline: [
          {
            kind: "feedback",
            id: 1,
            createdAt: "2026-01-01T00:00:00.000Z",
            feedbackContent: "Looks good",
            isPositive: true,
            isAdmin: false,
            isSystem: false,
            createdBy: "qa-1",
            rejectionReasonLabel: null,
            promptQualityRating: null,
          },
        ],
      }),
    ];
    expect(countRevisionFeedbackInTasks(tasks)).toBe(1);
  });

  it("formats tasks with timeline labels for the LLM prompt", () => {
    const formatted = formatRecentTasksForFeedbackAnalysis([sampleTask()]);
    expect(formatted).toContain("TASK 1: TASK-1");
    expect(formatted).toContain("[VERSION v1");
    expect(formatted).toContain("[QA FEEDBACK #42");
    expect(formatted).toContain("REVISION REQUESTED");
    expect(formatted).toContain("Clarify the expected output format.");
    expect(formatted).toContain("[VERSION v2");
  });

  it("labels verdicts for display", () => {
    expect(recentTaskFeedbackVerdictLabel("ignored_or_missed")).toBe("Ignored / missed");
  });
});
