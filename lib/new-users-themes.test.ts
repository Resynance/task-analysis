import { describe, expect, it } from "vitest";

import {
  formatGuidelinesReferenceBlock,
  NEW_USERS_LONG_HORIZON_TASKS_DIRECTIVE,
  NEW_USERS_SYNTHETIC_DATA_DIRECTIVE,
} from "./new-users-themes";

describe("NEW_USERS_SYNTHETIC_DATA_DIRECTIVE", () => {
  it("states that environment data is synthetic and realistic fixtures are expected", () => {
    expect(NEW_USERS_SYNTHETIC_DATA_DIRECTIVE).toContain("synthetic");
    expect(NEW_USERS_SYNTHETIC_DATA_DIRECTIVE).toContain("realistic");
    expect(NEW_USERS_SYNTHETIC_DATA_DIRECTIVE).toContain("credit-card");
    expect(NEW_USERS_SYNTHETIC_DATA_DIRECTIVE).toContain("Never");
  });
});

describe("NEW_USERS_LONG_HORIZON_TASKS_DIRECTIVE", () => {
  it("allows related multi-step workflows and limits split-task advice", () => {
    expect(NEW_USERS_LONG_HORIZON_TASKS_DIRECTIVE).toContain("multi-step");
    expect(NEW_USERS_LONG_HORIZON_TASKS_DIRECTIVE).toContain("related");
    expect(NEW_USERS_LONG_HORIZON_TASKS_DIRECTIVE).toContain(
      "split into separate tasks",
    );
  });
});

describe("formatGuidelinesReferenceBlock", () => {
  it("includes guideline names and content", () => {
    const block = formatGuidelinesReferenceBlock([
      { name: "Writer rubric", content: "Tasks must be feasible." },
    ]);
    expect(block).toContain("Writer rubric");
    expect(block).toContain("feasible");
  });

  it("handles empty list", () => {
    expect(formatGuidelinesReferenceBlock([])).toContain("No scoring guidelines");
  });
});
