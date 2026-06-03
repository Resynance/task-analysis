import { describe, expect, it } from "vitest";
import {
  collectUserTaskAuthenticityUserOptions,
  filterUserTaskAuthenticityTasks,
  parseUserTaskAuthenticityUserIds,
  USER_TASK_AUTHENTICITY_UNKNOWN_AUTHOR_ID,
} from "@/lib/user-task-authenticity-types";

describe("parseUserTaskAuthenticityUserIds", () => {
  it("parses comma-separated and repeated values", () => {
    expect(parseUserTaskAuthenticityUserIds("a,b, a")).toEqual(["a", "b"]);
    expect(parseUserTaskAuthenticityUserIds(["x", "y,z"])).toEqual(["x", "y", "z"]);
  });
});

describe("filterUserTaskAuthenticityTasks", () => {
  const tasks = [
    { id: "1", createdBy: "user-a" },
    { id: "2", createdBy: "user-b" },
    { id: "3", createdBy: null },
  ];

  it("returns all tasks when no filter is set", () => {
    expect(filterUserTaskAuthenticityTasks(tasks, undefined)).toHaveLength(3);
    expect(filterUserTaskAuthenticityTasks(tasks, [])).toHaveLength(3);
  });

  it("filters by author id and unknown bucket", () => {
    expect(filterUserTaskAuthenticityTasks(tasks, ["user-a"]).map((t) => t.id)).toEqual([
      "1",
    ]);
    expect(
      filterUserTaskAuthenticityTasks(tasks, [USER_TASK_AUTHENTICITY_UNKNOWN_AUTHOR_ID]).map(
        (t) => t.id,
      ),
    ).toEqual(["3"]);
  });
});

describe("collectUserTaskAuthenticityUserOptions", () => {
  it("builds sorted options with display names and unknown bucket", () => {
    const nameByUserId = new Map([["user-b", "Bob"]]);
    const options = collectUserTaskAuthenticityUserOptions(
      [
        { createdBy: "user-a" },
        { createdBy: "user-b" },
        { createdBy: "user-b" },
        { createdBy: null },
      ],
      nameByUserId,
    );
    expect(options).toEqual([
      { id: "user-b", label: "Bob", taskCount: 2 },
      { id: "user-a", label: "user-a", taskCount: 1 },
      {
        id: USER_TASK_AUTHENTICITY_UNKNOWN_AUTHOR_ID,
        label: "Unknown author",
        taskCount: 1,
      },
    ]);
  });
});
