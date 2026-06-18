import { describe, expect, it } from "vitest";
import { isTaskUserStoryAlignmentScopedRow } from "@/lib/task-user-story-alignment-scope";

describe("isTaskUserStoryAlignmentScopedRow", () => {
  it("includes explicit production tasks", () => {
    expect(
      isTaskUserStoryAlignmentScopedRow({
        extra: { task_lifecycle_status: "production" },
        projectKey: "long-horizon",
      }),
    ).toBe(true);
  });

  it("excludes non-production and unset lifecycle", () => {
    expect(
      isTaskUserStoryAlignmentScopedRow({
        extra: { task_lifecycle_status: "discarded" },
        projectKey: "long-horizon",
      }),
    ).toBe(false);
    expect(
      isTaskUserStoryAlignmentScopedRow({
        extra: { task_lifecycle_status: "draft" },
        projectKey: "long-horizon",
      }),
    ).toBe(false);
    expect(
      isTaskUserStoryAlignmentScopedRow({
        extra: {},
        projectKey: "long-horizon",
      }),
    ).toBe(false);
  });

  it("excludes tryouts import project", () => {
    expect(
      isTaskUserStoryAlignmentScopedRow({
        extra: { task_lifecycle_status: "production" },
        projectKey: "tryouts",
      }),
    ).toBe(false);
  });
});
