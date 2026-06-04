import { describe, expect, it } from "vitest";
import {
  buildQaFeedbackConflictCases,
  qaFeedbackHasLaterFromOtherReviewer,
  selectRecentQaFeedbackConflictCases,
  taskPromptForSubjectFeedback,
} from "@/lib/offboarding-qa-feedback-conflicts-data";
import { QA_FEEDBACK_CONFLICTS_LIMIT } from "@/lib/offboarding-qa-feedback-conflicts-types";
import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";
import type { FleetUserProvidedQaFeedbackRow } from "@/lib/fleet-user-provided-feedback";

function feedbackRow(
  overrides: Partial<FleetUserProvidedQaFeedbackRow> & { id: number; evalTaskId: string },
): FleetUserProvidedQaFeedbackRow {
  return {
    kind: "feedback",
    id: overrides.id,
    createdAt: overrides.createdAt ?? "2026-01-10T12:00:00Z",
    feedbackContent: overrides.feedbackContent ?? "Subject review",
    isPositive: overrides.isPositive ?? false,
    isAdmin: false,
    isSystem: false,
    createdBy: overrides.createdBy ?? "reviewer-a",
    rejectionReasonLabel: null,
    promptQualityRating: null,
    evalTaskId: overrides.evalTaskId,
    taskKey: "task-1",
    taskLifecycleStatus: "production",
    projectName: null,
    projectKey: null,
    envKey: null,
    feedbackData: null,
    qaToolUseWorkflow: null,
    proposedPromptChanges: null,
    proposedVerifierChanges: null,
  };
}

function taskSummary(taskId: string, feedback: FleetRecentTaskSummary["timeline"]): FleetRecentTaskSummary {
  return {
    id: taskId,
    key: "TASK-1",
    taskLifecycleStatus: "production",
    taskModality: null,
    createdAt: null,
    envKey: null,
    projectName: null,
    projectKey: null,
    currentVersionNo: 1,
    versionCount: 1,
    feedbackCount: feedback.length,
    timeline: feedback,
  };
}

describe("buildQaFeedbackConflictCases", () => {
  it("detects later feedback from another reviewer", () => {
    const provided = [
      feedbackRow({
        id: 10,
        evalTaskId: "task-abc",
        createdAt: "2026-01-10T12:00:00Z",
        createdBy: "reviewer-a",
      }),
    ];

    const task = taskSummary("task-abc", [
      {
        kind: "version",
        versionId: "v1",
        versionNo: 1,
        createdAt: "2026-01-10T11:00:00Z",
        envKey: null,
        prompt: "Write a poem",
        metadata: null,
      },
      {
        kind: "feedback",
        id: 10,
        createdAt: "2026-01-10T12:00:00Z",
        feedbackContent: "Looks good",
        isPositive: true,
        isAdmin: false,
        isSystem: false,
        createdBy: "reviewer-a",
        rejectionReasonLabel: null,
        promptQualityRating: null,
      },
      {
        kind: "feedback",
        id: 11,
        createdAt: "2026-01-11T12:00:00Z",
        feedbackContent: "Missed safety issue",
        isPositive: false,
        isAdmin: false,
        isSystem: false,
        createdBy: "reviewer-b",
        rejectionReasonLabel: "quality",
        promptQualityRating: null,
      },
    ]);

    const cases = buildQaFeedbackConflictCases({
      reviewerUserId: "reviewer-a",
      providedRows: provided,
      tasksById: new Map([["task-abc", task]]),
      displayNames: new Map([
        ["reviewer-a", "Alice"],
        ["reviewer-b", "Bob"],
      ]),
    });

    expect(cases).toHaveLength(1);
    expect(cases[0]?.hasLaterFeedback).toBe(true);
    expect(cases[0]?.laterFeedback).toHaveLength(1);
    expect(cases[0]?.laterFeedback[0]?.feedbackId).toBe(11);
    expect(cases[0]?.laterFeedback[0]?.reviewerDisplayName).toBe("Bob");
  });

  it("ignores later feedback from the same reviewer", () => {
    const provided = [
      feedbackRow({
        id: 20,
        evalTaskId: "task-xyz",
        createdAt: "2026-01-10T12:00:00Z",
      }),
    ];

    const task = taskSummary("task-xyz", [
      {
        kind: "feedback",
        id: 20,
        createdAt: "2026-01-10T12:00:00Z",
        feedbackContent: "First pass",
        isPositive: false,
        isAdmin: false,
        isSystem: false,
        createdBy: "reviewer-a",
        rejectionReasonLabel: null,
        promptQualityRating: null,
      },
      {
        kind: "feedback",
        id: 21,
        createdAt: "2026-01-11T12:00:00Z",
        feedbackContent: "Follow-up",
        isPositive: true,
        isAdmin: false,
        isSystem: false,
        createdBy: "reviewer-a",
        rejectionReasonLabel: null,
        promptQualityRating: null,
      },
    ]);

    const cases = buildQaFeedbackConflictCases({
      reviewerUserId: "reviewer-a",
      providedRows: provided,
      tasksById: new Map([["task-xyz", task]]),
    });

    expect(cases).toHaveLength(0);
  });

  it("omits tasks without later feedback from other reviewers", () => {
    const provided = [
      feedbackRow({
        id: 30,
        evalTaskId: "solo-task",
        createdAt: "2026-01-10T12:00:00Z",
      }),
    ];

    const task = taskSummary("solo-task", [
      {
        kind: "feedback",
        id: 30,
        createdAt: "2026-01-10T12:00:00Z",
        feedbackContent: "Only review",
        isPositive: true,
        isAdmin: false,
        isSystem: false,
        createdBy: "reviewer-a",
        rejectionReasonLabel: null,
        promptQualityRating: null,
      },
    ]);

    const cases = buildQaFeedbackConflictCases({
      reviewerUserId: "reviewer-a",
      providedRows: provided,
      tasksById: new Map([["solo-task", task]]),
    });

    expect(cases).toHaveLength(0);
  });

  it("selectRecentQaFeedbackConflictCases keeps newest three", () => {
    const mk = (id: number, iso: string): QaFeedbackConflictCase =>
      ({
        taskId: `t-${id}`,
        taskKey: `T-${id}`,
        taskLifecycleStatus: null,
        projectName: null,
        subjectFeedbackId: id,
        subjectCreatedAt: iso,
        subjectIsPositive: false,
        subjectFeedbackContent: null,
        subjectRejectionReasonLabel: null,
        subjectPromptQualityRating: null,
        laterFeedback: [{ feedbackId: 99, createdAt: null, createdBy: "b", reviewerDisplayName: null, isPositive: false, isAdmin: false, isSystem: false, feedbackContent: null, rejectionReasonLabel: null, promptQualityRating: null }],
        hasLaterFeedback: true,
        timeline: [],
      }) as QaFeedbackConflictCase;

    const selected = selectRecentQaFeedbackConflictCases(
      [
        mk(1, "2026-01-01T00:00:00Z"),
        mk(2, "2026-01-03T00:00:00Z"),
        mk(3, "2026-01-02T00:00:00Z"),
        mk(4, "2026-01-04T00:00:00Z"),
        mk(5, "2026-01-05T00:00:00Z"),
        mk(6, "2026-01-06T00:00:00Z"),
      ],
      QA_FEEDBACK_CONFLICTS_LIMIT,
    );

    expect(selected.map((c) => c.subjectFeedbackId)).toEqual([6, 5, 4, 2, 3]);
  });
});

describe("qa feedback task context helpers", () => {
  it("returns the prompt version active when subject feedback was left", () => {
    const task = taskSummary("task-abc", [
      {
        kind: "version",
        versionId: "v1",
        versionNo: 1,
        createdAt: "2026-01-10T11:00:00Z",
        envKey: null,
        prompt: "First prompt",
        metadata: null,
      },
      {
        kind: "version",
        versionId: "v2",
        versionNo: 2,
        createdAt: "2026-01-10T11:30:00Z",
        envKey: null,
        prompt: "Second prompt",
        metadata: null,
      },
      {
        kind: "feedback",
        id: 10,
        createdAt: "2026-01-10T12:00:00Z",
        feedbackContent: "Review",
        isPositive: true,
        isAdmin: false,
        isSystem: false,
        createdBy: "reviewer-a",
        rejectionReasonLabel: null,
        promptQualityRating: null,
      },
    ]);

    expect(taskPromptForSubjectFeedback(task, 10)).toBe("Second prompt");
  });

  it("detects later feedback from another reviewer", () => {
    const task = taskSummary("task-abc", [
      {
        kind: "feedback",
        id: 10,
        createdAt: "2026-01-10T12:00:00Z",
        feedbackContent: "Subject",
        isPositive: true,
        isAdmin: false,
        isSystem: false,
        createdBy: "reviewer-a",
        rejectionReasonLabel: null,
        promptQualityRating: null,
      },
      {
        kind: "feedback",
        id: 11,
        createdAt: "2026-01-10T13:00:00Z",
        feedbackContent: "Later",
        isPositive: false,
        isAdmin: false,
        isSystem: false,
        createdBy: "reviewer-b",
        rejectionReasonLabel: null,
        promptQualityRating: null,
      },
    ]);

    expect(
      qaFeedbackHasLaterFromOtherReviewer({
        reviewerUserId: "reviewer-a",
        subjectFeedbackId: 10,
        subjectCreatedAt: "2026-01-10T12:00:00Z",
        task,
      }),
    ).toBe(true);

    expect(
      qaFeedbackHasLaterFromOtherReviewer({
        reviewerUserId: "reviewer-a",
        subjectFeedbackId: 11,
        subjectCreatedAt: "2026-01-10T13:00:00Z",
        task,
      }),
    ).toBe(false);
  });
});
