import { describe, expect, it } from "vitest";
import type { PodMenteeActivityBundle } from "@/lib/mentorship-metrics";
import {
  computePodRejectionReasonBreakdown,
  splitCompoundReasonLabel,
} from "@/lib/mentorship-pod-rejection-reasons";

function bundle(
  feedbackRows: PodMenteeActivityBundle["feedbackRows"],
): PodMenteeActivityBundle {
  const promptMeta = [
    {
      id: "p1",
      projectKey: "proj",
      envKey: null,
      guidelineId: "g1",
      extra: {
        created_by: "user-1",
        created_by_email: "ada@example.com",
      },
      createdAt: new Date("2026-05-01T00:00:00.000Z"),
      analyzedAt: null,
      score: null,
      rationale: null,
      sourceKey: "task-a",
      sourceId: null,
      taskModality: null,
      sourceCreated: null,
    },
  ];
  return {
    feedbackRows,
    promptMeta: promptMeta as PodMenteeActivityBundle["promptMeta"],
    menteeMatchers: [
      {
        rawKey: "email:ada@example.com",
        matchKeys: new Set(["email:ada@example.com"]),
        matchesPrompt: () => true,
        matchesAuthorKeys: (keys) => keys.has("email:ada@example.com"),
      },
    ],
    feedbackTaskKeys: (row) => {
      const keys: string[] = [];
      if (row.taskKey?.trim()) keys.push(row.taskKey.trim().toLowerCase());
      if (row.taskId?.trim()) keys.push(row.taskId.trim().toLowerCase());
      return [...new Set(keys)];
    },
  };
}

describe("computePodRejectionReasonBreakdown", () => {
  it("counts rejection_reason_label on rejected feedback for pod mentees", () => {
    const b = bundle([
      {
        id: "f1",
        extra: {
          is_positive: false,
          rejection_reason_label: "Unclear or ambiguous",
        },
        taskKey: "task-a",
        taskId: null,
        createdById: null,
        createdByName: null,
        createdByEmail: "ada@example.com",
        createdAt: new Date("2026-05-10T00:00:00.000Z"),
        sourceCreated: null,
      },
      {
        id: "f2",
        extra: {
          is_positive: false,
          rejection_reason_label: "Doesn't follow user story",
        },
        taskKey: "task-a",
        taskId: null,
        createdById: null,
        createdByName: null,
        createdByEmail: "ada@example.com",
        createdAt: new Date("2026-05-11T00:00:00.000Z"),
        sourceCreated: null,
      },
      {
        id: "f3",
        extra: {
          is_positive: false,
          rejection_reason_label: "Unclear or ambiguous",
        },
        taskKey: "task-a",
        taskId: null,
        createdById: null,
        createdByName: null,
        createdByEmail: "ada@example.com",
        createdAt: new Date("2026-05-12T00:00:00.000Z"),
        sourceCreated: null,
      },
      {
        id: "f4",
        extra: { is_positive: true },
        taskKey: "task-a",
        taskId: null,
        createdById: null,
        createdByName: null,
        createdByEmail: null,
        createdAt: new Date("2026-05-13T00:00:00.000Z"),
        sourceCreated: null,
      },
    ]);

    const snap = computePodRejectionReasonBreakdown(b);
    expect(snap.rejectedFeedbackCount).toBe(3);
    expect(snap.reasons).toEqual([
      { reason: "Unclear or ambiguous", count: 2 },
      { reason: "Doesn't follow user story", count: 1 },
    ]);
    expect(snap.groupedReasons).toEqual([
      { reason: "Unclear or ambiguous", count: 2 },
      { reason: "Doesn't follow user story", count: 1 },
    ]);
  });

  it("splits compound labels into grouped reasons", () => {
    const b = bundle([
      {
        id: "f1",
        extra: {
          is_positive: false,
          rejection_reason_label: "Prompt is unclear or ambiguous, Task cannot be completed as described",
        },
        taskKey: "task-a",
        taskId: null,
        createdById: null,
        createdByName: null,
        createdByEmail: "ada@example.com",
        createdAt: new Date("2026-05-10T00:00:00.000Z"),
        sourceCreated: null,
      },
      {
        id: "f2",
        extra: {
          is_positive: false,
          rejection_reason_label: "Prompt is unclear or ambiguous",
        },
        taskKey: "task-a",
        taskId: null,
        createdById: null,
        createdByName: null,
        createdByEmail: "ada@example.com",
        createdAt: new Date("2026-05-11T00:00:00.000Z"),
        sourceCreated: null,
      },
      {
        id: "f3",
        extra: {
          is_positive: false,
          rejection_reason_label: "Prompt contains factual errors, Prompt is too simple or trivial",
        },
        taskKey: "task-a",
        taskId: null,
        createdById: null,
        createdByName: null,
        createdByEmail: "ada@example.com",
        createdAt: new Date("2026-05-12T00:00:00.000Z"),
        sourceCreated: null,
      },
    ]);

    const snap = computePodRejectionReasonBreakdown(b);
    expect(snap.rejectedFeedbackCount).toBe(3);
    expect(snap.reasons).toHaveLength(3);
    expect(snap.groupedReasons).toEqual([
      { reason: "Prompt is unclear or ambiguous", count: 2 },
      { reason: "Prompt contains factual errors", count: 1 },
      { reason: "Prompt is too simple or trivial", count: 1 },
      { reason: "Task cannot be completed as described", count: 1 },
    ]);
  });
});

describe("splitCompoundReasonLabel", () => {
  it("returns single reasons as-is", () => {
    expect(splitCompoundReasonLabel("Prompt is unclear or ambiguous")).toEqual([
      "Prompt is unclear or ambiguous",
    ]);
  });

  it("splits on comma followed by capital letter", () => {
    expect(
      splitCompoundReasonLabel(
        "Prompt is unclear or ambiguous, Task cannot be completed as described",
      ),
    ).toEqual([
      "Prompt is unclear or ambiguous",
      "Task cannot be completed as described",
    ]);
  });

  it("does not split on comma followed by lowercase", () => {
    expect(
      splitCompoundReasonLabel("Doesn't follow user story/scenario, but is otherwise fine"),
    ).toEqual(["Doesn't follow user story/scenario, but is otherwise fine"]);
  });

  it("splits on semicolons", () => {
    expect(
      splitCompoundReasonLabel("Prompt is unclear; Verifier doesn't correctly validate the task"),
    ).toEqual([
      "Prompt is unclear",
      "Verifier doesn't correctly validate the task",
    ]);
  });

  it("handles three-part compound label", () => {
    expect(
      splitCompoundReasonLabel(
        "Prompt is unclear or ambiguous, Prompt contains factual errors, Task cannot be completed as described",
      ),
    ).toEqual([
      "Prompt is unclear or ambiguous",
      "Prompt contains factual errors",
      "Task cannot be completed as described",
    ]);
  });
});
