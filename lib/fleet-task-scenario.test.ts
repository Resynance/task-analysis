import { describe, expect, it } from "vitest";
import { scenarioFromRawTarget } from "@/lib/fleet-task-scenario";

describe("scenarioFromRawTarget", () => {
  it("reads user story from nested task_scenarios embed", () => {
    expect(
      scenarioFromRawTarget({
        id: "target-1",
        task_scenario_id: 18973,
        task_scenarios: {
          id: 18973,
          scenario_title: "Impact vs Effort",
          user_story: "As a PM, I want to prioritize work.",
        },
      }),
    ).toEqual({
      taskScenarioId: 18973,
      scenarioTitle: "Impact vs Effort",
      userStory: "As a PM, I want to prioritize work.",
    });
  });

  it("supports task_scenario alias embeds", () => {
    expect(
      scenarioFromRawTarget({
        task_scenario: {
          id: 42,
          scenario_title: "Alias scenario",
          user_story: "Story text",
        },
      }),
    ).toEqual({
      taskScenarioId: 42,
      scenarioTitle: "Alias scenario",
      userStory: "Story text",
    });
  });

  it("returns nulls when no scenario is linked", () => {
    expect(scenarioFromRawTarget(null)).toEqual({
      taskScenarioId: null,
      scenarioTitle: null,
      userStory: null,
    });
  });
});
