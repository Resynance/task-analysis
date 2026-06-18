import { describe, expect, it } from "vitest";
import { computeHighRejectionMetricsFromTasks } from "@/lib/offboarding-review-high-rejection-metrics";
import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";

function task(
  overrides: Partial<FleetRecentTaskSummary> & Pick<FleetRecentTaskSummary, "id">,
): FleetRecentTaskSummary {
  return {
    key: overrides.key ?? "task_abc",
    taskLifecycleStatus: "production",
    taskModality: null,
    createdAt: "2026-01-01T00:00:00Z",
    envKey: "quickbooks",
    projectName: "Fleet",
    projectKey: "fleet",
    currentVersionNo: 2,
    versionCount: 2,
    feedbackCount: 2,
    timeline: [],
    ...overrides,
  };
}

describe("computeHighRejectionMetricsFromTasks", () => {
  it("computes rejection rate from human QA feedback on writer tasks", () => {
    const metrics = computeHighRejectionMetricsFromTasks([
      task({
        id: "t1",
        timeline: [
          {
            kind: "version",
            versionId: "v1",
            versionNo: 1,
            createdAt: "2026-01-01T00:00:00Z",
            envKey: "quickbooks",
            prompt: "Do thing",
            metadata: null,
            resubmissionNotes: null,
          },
          {
            kind: "feedback",
            id: 1,
            createdAt: "2026-01-01T01:00:00Z",
            feedbackContent: "Fix ambiguity",
            isPositive: false,
            isAdmin: false,
            isSystem: false,
            createdBy: "qa-1",
            rejectionReasonLabel: "Prompt is unclear or ambiguous",
            promptQualityRating: null,
            attemptedActions: null,
            taskFeedbackDetail: null,
            generalFeedback: null,
          },
          {
            kind: "feedback",
            id: 2,
            createdAt: "2026-01-01T02:00:00Z",
            feedbackContent: "Looks good",
            isPositive: true,
            isAdmin: false,
            isSystem: false,
            createdBy: "qa-1",
            rejectionReasonLabel: null,
            promptQualityRating: null,
            attemptedActions: null,
            taskFeedbackDetail: null,
            generalFeedback: null,
          },
        ],
      }),
      task({
        id: "t2",
        key: "task_def",
        timeline: [
          {
            kind: "feedback",
            id: 3,
            createdAt: "2026-01-02T00:00:00Z",
            feedbackContent: "Too simple",
            isPositive: false,
            isAdmin: false,
            isSystem: false,
            createdBy: "qa-2",
            rejectionReasonLabel: "Prompt is too simple or trivial",
            promptQualityRating: null,
            attemptedActions: null,
            taskFeedbackDetail: null,
            generalFeedback: null,
          },
        ],
      }),
    ]);

    expect(metrics.classifiedFeedbackCount).toBe(3);
    expect(metrics.rejectedCount).toBe(2);
    expect(metrics.approvedCount).toBe(1);
    expect(metrics.rejectionRatePercent).toBeCloseTo(66.7, 1);
    expect(metrics.tasksWithRejectionCount).toBe(2);
    expect(metrics.rejectionReasonBreakdown).toHaveLength(2);
    expect(metrics.rejectionReasonBreakdown).toEqual(
      expect.arrayContaining([
        { reason: "Prompt is unclear or ambiguous", count: 1 },
        { reason: "Prompt is too simple or trivial", count: 1 },
      ]),
    );
  });

  it("captures fallback context when revision feedback has no structured reason", () => {
    const metrics = computeHighRejectionMetricsFromTasks([
      task({
        id: "t1",
        timeline: [
          {
            kind: "feedback",
            id: 9,
            createdAt: "2026-01-03T00:00:00Z",
            feedbackContent: "The scenario title does not match the prompt.",
            isPositive: false,
            isAdmin: false,
            isSystem: false,
            createdBy: "qa-3",
            rejectionReasonLabel: null,
            promptQualityRating: "bottom_10",
            attemptedActions: null,
            taskFeedbackDetail: null,
            generalFeedback: null,
          },
        ],
      }),
    ]);

    expect(metrics.unlabeledRejectionCount).toBe(1);
    expect(metrics.unlabeledRejections[0]?.displaySummary).toContain("bottom_10");
    expect(metrics.unlabeledRejections[0]?.displaySummary).toContain(
      "scenario title",
    );
    expect(metrics.tasks[0]?.rejectionContextNotes[0]).toContain("bottom_10");
    expect(metrics.rejectionReasonBreakdown).toEqual([
      { reason: "(No structured reason)", count: 1 },
    ]);
  });

  it("ignores system feedback", () => {
    const metrics = computeHighRejectionMetricsFromTasks([
      task({
        id: "t1",
        timeline: [
          {
            kind: "feedback",
            id: 1,
            createdAt: "2026-01-01T00:00:00Z",
            feedbackContent: "system",
            isPositive: false,
            isAdmin: false,
            isSystem: true,
            createdBy: null,
            rejectionReasonLabel: null,
            promptQualityRating: null,
            attemptedActions: null,
            taskFeedbackDetail: null,
            generalFeedback: null,
          },
        ],
      }),
    ]);

    expect(metrics.classifiedFeedbackCount).toBe(0);
    expect(metrics.rejectionRatePercent).toBeNull();
  });
});
