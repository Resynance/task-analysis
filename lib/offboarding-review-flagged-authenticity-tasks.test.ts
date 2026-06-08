import { describe, expect, it } from "vitest";
import {
  fleetTaskMatchesRef,
  mergeAuthenticityInputTasksWithFlagged,
  mergeOffboardingAuthenticityTasksWithFlagged,
  promptRowMatchesRef,
  taskRefMatchKeys,
} from "@/lib/offboarding-review-flagged-authenticity-tasks";
import type { UserTaskAuthenticityInputTask } from "@/lib/user-task-authenticity-types";

function inputTask(id: string): UserTaskAuthenticityInputTask {
  return {
    id,
    sourceIndex: 0,
    title: null,
    text: `text-${id}`,
    createdBy: "user-1",
    project: null,
    environment: null,
    createdAtIso: null,
  };
}

describe("taskRefMatchKeys", () => {
  it("normalizes TASK- keys and task_ prefixes", () => {
    expect(taskRefMatchKeys("TASK-abc")).toContain("task-abc");
    expect(taskRefMatchKeys("task_abc")).toContain("task-abc");
  });
});

describe("promptRowMatchesRef", () => {
  it("matches sourceKey and sourceId", () => {
    expect(
      promptRowMatchesRef({ sourceId: "uuid-1", sourceKey: "TASK-abc" }, "task-abc"),
    ).toBe(true);
    expect(promptRowMatchesRef({ sourceId: "uuid-1", sourceKey: null }, "uuid-1")).toBe(
      true,
    );
  });
});

describe("fleetTaskMatchesRef", () => {
  it("matches fleet id and key", () => {
    expect(
      fleetTaskMatchesRef(
        {
          id: "uuid-1",
          key: "TASK-abc",
          hasQaFeedback: false,
        } as never,
        "TASK-abc",
      ),
    ).toBe(true);
  });
});

describe("mergeAuthenticityInputTasksWithFlagged", () => {
  it("always includes flagged tasks and fills remaining slots from standard", () => {
    const flagged = [inputTask("flag-1"), inputTask("flag-2")];
    const standard = Array.from({ length: 5 }, (_, i) => inputTask(`std-${i}`));
    const merged = mergeAuthenticityInputTasksWithFlagged(flagged, standard, 3);
    expect(merged.map((t) => t.id)).toEqual(["flag-1", "flag-2", "std-0"]);
  });

  it("dedupes when standard overlaps flagged", () => {
    const flagged = [inputTask("shared")];
    const standard = [inputTask("shared"), inputTask("other")];
    const merged = mergeAuthenticityInputTasksWithFlagged(flagged, standard, 10);
    expect(merged.map((t) => t.id)).toEqual(["shared", "other"]);
  });
});

describe("mergeOffboardingAuthenticityTasksWithFlagged", () => {
  it("prioritizes flagged tasks over the maxTasks cap", () => {
    const flagged = [{ id: "f1" } as never, { id: "f2" } as never];
    const standard = [{ id: "s1" } as never];
    const merged = mergeOffboardingAuthenticityTasksWithFlagged(flagged, standard, 2);
    expect(merged.map((t) => t.id)).toEqual(["f1", "f2"]);
  });
});
