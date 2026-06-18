import { describe, expect, it } from "vitest";
import { resolvePromptUserStory } from "@/lib/resolve-prompt-user-story";

describe("resolvePromptUserStory", () => {
  it("prefers extra.user_story over scenarios lookup", () => {
    expect(
      resolvePromptUserStory("quickbooks", {
        user_story: "From extra",
        task_project_target_id: "missing-id",
      }),
    ).toEqual({ userStory: "From extra", source: "extra" });
  });

  it("returns null when no story is available", () => {
    expect(resolvePromptUserStory("quickbooks", { key: "TASK-1" })).toEqual({
      userStory: null,
      source: null,
    });
  });
});
