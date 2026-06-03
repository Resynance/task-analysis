import { describe, expect, it } from "vitest";
import { limitAuthenticityPromptRowsToMostRecent } from "@/lib/user-task-authenticity-prompt-limit";

describe("limitAuthenticityPromptRowsToMostRecent", () => {
  it("keeps the N most recent rows by sourceCreated", () => {
    const rows = [
      { id: "old", sourceCreated: new Date("2026-01-01"), createdAt: new Date(), extra: {} },
      { id: "mid", sourceCreated: new Date("2026-02-01"), createdAt: new Date(), extra: {} },
      { id: "new", sourceCreated: new Date("2026-03-01"), createdAt: new Date(), extra: {} },
    ];
    const limited = limitAuthenticityPromptRowsToMostRecent(rows, 2, false);
    expect(limited.map((r) => r.id)).toEqual(["new", "mid"]);
  });

  it("limits per author when requested", () => {
    const rows = [
      {
        id: "a1",
        sourceCreated: new Date("2026-03-01"),
        createdAt: new Date(),
        extra: { created_by: "user-a" },
      },
      {
        id: "a2",
        sourceCreated: new Date("2026-02-01"),
        createdAt: new Date(),
        extra: { created_by: "user-a" },
      },
      {
        id: "b1",
        sourceCreated: new Date("2026-03-01"),
        createdAt: new Date(),
        extra: { created_by: "user-b" },
      },
    ];
    const limited = limitAuthenticityPromptRowsToMostRecent(rows, 1, true);
    expect(limited.map((r) => r.id).sort()).toEqual(["a1", "b1"]);
  });
});
