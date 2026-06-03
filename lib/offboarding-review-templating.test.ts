import { describe, expect, it } from "vitest";
import {
  buildOffboardingTemplatingSnapshot,
  isSuspectedTemplatedTask,
  templateGroupStatsFromTaskTexts,
} from "@/lib/offboarding-review-templating";
import type { UserTaskAuthenticityTaskResult } from "@/lib/user-task-authenticity-types";

function task(
  id: string,
  text: string,
  overrides?: Partial<UserTaskAuthenticityTaskResult>,
): UserTaskAuthenticityTaskResult {
  return {
    id,
    sourceIndex: 0,
    title: null,
    createdBy: "user-1",
    project: null,
    environment: null,
    createdAtIso: null,
    aht: null,
    text,
    textPreview: text.slice(0, 80),
    deterministicScore: 10,
    risk: "low",
    signals: [],
    nearestNeighbor: null,
    templateGroupSize: 1,
    llm: null,
    llmReviews: [],
    ...overrides,
  };
}

describe("offboarding templating analysis", () => {
  it("detects repeated opening templates across tasks", () => {
    const sharedOpening =
      "You are working in the Harbor environment. Complete the following workflow step by step using the standard template format for all submissions.";
    const stats = templateGroupStatsFromTaskTexts([
      { text: `${sharedOpening} First variant ending here.` },
      { text: `${sharedOpening} Second variant ending here.` },
      { text: "Completely different prompt structure for task C." },
    ]);
    expect(stats.templateGroupCount).toBe(1);
    expect(stats.maxTemplateGroupSize).toBe(2);
  });

  it("flags tasks in shared template groups or with high overlap", () => {
    expect(
      isSuspectedTemplatedTask(
        task("a", "x", {
          templateGroupSize: 3,
          signals: [{ kind: "templated", score: 60, label: "t", evidence: [] }],
        }),
      ),
    ).toBe(true);
    expect(
      isSuspectedTemplatedTask(
        task("b", "x", {
          nearestNeighbor: { id: "c", score: 40 },
        }),
      ),
    ).toBe(true);
    expect(isSuspectedTemplatedTask(task("c", "unique prompt"))).toBe(false);
  });

  it("builds a completed snapshot summary", () => {
    const sharedOpening =
      "You are working in the Harbor environment. Complete the following workflow step by step using the standard template format for all submissions.";
    const snapshot = buildOffboardingTemplatingSnapshot(
      [
        task("a", `${sharedOpening} First variant ending here.`, {
          templateGroupSize: 2,
          signals: [{ kind: "templated", score: 45, label: "t", evidence: [] }],
        }),
        task("b", `${sharedOpening} Second variant ending here.`, {
          templateGroupSize: 2,
        }),
        task("c", "unique task body"),
      ],
      "2026-06-01T12:00:00.000Z",
      null,
    );
    expect(snapshot.status).toBe("completed");
    expect(snapshot.taskCount).toBe(3);
    expect(snapshot.suspectedTaskCount).toBe(2);
    expect(snapshot.templateGroupCount).toBeGreaterThanOrEqual(1);
  });
});
