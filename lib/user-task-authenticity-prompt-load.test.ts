import { describe, expect, it } from "vitest";
import { promptRowsToAuthenticityInputTasks } from "@/lib/user-task-authenticity-analysis";

describe("promptRowsToAuthenticityInputTasks", () => {
  it("maps prompt rows and skips empty bodies", () => {
    const { tasks, skippedEmptyBody } = promptRowsToAuthenticityInputTasks([
      {
        id: "cuid-1",
        body: "  Do the thing  ",
        sourceId: "src-1",
        sourceKey: "task_key_1",
        projectKey: "finance",
        envKey: "harbor",
        extra: {
          created_by: "user-a",
          project_name: "Finance",
          created_at: "2026-02-01T00:00:00.000Z",
        },
        sourceCreated: new Date("2026-02-01T00:00:00.000Z"),
        createdAt: new Date("2026-01-15T00:00:00.000Z"),
      },
      {
        id: "cuid-2",
        body: "   ",
        sourceId: null,
        sourceKey: null,
        projectKey: "",
        envKey: null,
        extra: null,
        sourceCreated: null,
        createdAt: new Date(),
      },
      {
        id: "cuid-3",
        body: "Second prompt",
        sourceId: "src-3",
        sourceKey: null,
        projectKey: "demo",
        envKey: "fos-code",
        extra: { created_by: "user-b" },
        sourceCreated: null,
        createdAt: new Date("2026-03-01T00:00:00.000Z"),
      },
    ]);

    expect(skippedEmptyBody).toBe(1);
    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toMatchObject({
      id: "task_key_1",
      text: "Do the thing",
      createdBy: "user-a",
      project: "Finance",
      environment: "harbor",
      createdAtIso: "2026-02-01T00:00:00.000Z",
    });
    expect(tasks[1]).toMatchObject({
      id: "src-3",
      text: "Second prompt",
      createdBy: "user-b",
    });
  });
});
