import { describe, expect, it } from "vitest";
import {
  resolveSlackArchiveRefreshTasks,
  SLACK_ARCHIVE_REFRESH_TASKS,
} from "@/lib/slack-archives-refresh";

describe("slack-archives-refresh", () => {
  it("lists all project archive refresh tasks in stable order", () => {
    expect(SLACK_ARCHIVE_REFRESH_TASKS.map((task) => task.id)).toEqual([
      "weekly-slack-summary",
      "offboarding-review",
      "core-team-applications",
      "writer-quality-analysis",
      "openclaw-issue-tracker",
      "mentorship",
    ]);
  });

  it("filters tasks by id", () => {
    const tasks = resolveSlackArchiveRefreshTasks([
      "offboarding-review",
      "core-team-applications",
    ]);
    expect(tasks.map((task) => task.id)).toEqual([
      "offboarding-review",
      "core-team-applications",
    ]);
  });

  it("throws when no task ids match", () => {
    expect(() => resolveSlackArchiveRefreshTasks(["not-a-task" as never])).toThrow(
      /No matching slack archive refresh tasks/,
    );
  });
});
