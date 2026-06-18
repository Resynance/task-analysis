import { describe, expect, it } from "vitest";
import {
  getUserStoryFromPromptExtra,
  mergeScenarioFieldsIntoPromptExtra,
} from "@/lib/prompt-extra-user-story";

describe("prompt extra user story helpers", () => {
  it("reads user_story from extra", () => {
    expect(getUserStoryFromPromptExtra({ user_story: "  Story text  " })).toBe(
      "Story text",
    );
    expect(getUserStoryFromPromptExtra({ user_story: "" })).toBeNull();
  });

  it("merges scenario fields into extra", () => {
    expect(
      mergeScenarioFieldsIntoPromptExtra(
        { key: "TASK-1" },
        {
          userStory: "As a user, I want …",
          scenarioTitle: "Checkout flow",
          taskScenarioId: 42,
        },
      ),
    ).toEqual({
      key: "TASK-1",
      user_story: "As a user, I want …",
      scenario_title: "Checkout flow",
      task_scenario_id: 42,
    });
  });
});
