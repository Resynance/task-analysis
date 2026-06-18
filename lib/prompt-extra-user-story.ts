export function getUserStoryFromPromptExtra(extra: unknown): string | null {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return null;
  const value = (extra as Record<string, unknown>).user_story;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function mergeScenarioFieldsIntoPromptExtra(
  extra: unknown,
  input: {
    userStory?: string | null;
    scenarioTitle?: string | null;
    taskScenarioId?: number | null;
  },
): Record<string, unknown> {
  const base =
    extra && typeof extra === "object" && !Array.isArray(extra)
      ? { ...(extra as Record<string, unknown>) }
      : {};

  if (input.userStory?.trim()) {
    base.user_story = input.userStory.trim();
  }
  if (input.scenarioTitle?.trim()) {
    base.scenario_title = input.scenarioTitle.trim();
  }
  if (input.taskScenarioId != null) {
    base.task_scenario_id = input.taskScenarioId;
  }

  return base;
}
