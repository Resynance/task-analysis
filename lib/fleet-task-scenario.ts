export type FleetTaskScenarioSnapshot = {
  taskScenarioId: number | null;
  scenarioTitle: string | null;
  userStory: string | null;
};

export type RawFleetTaskScenarioEmbed = {
  id?: number | string | null;
  scenario_title?: string | null;
  user_story?: string | null;
};

export type RawFleetTaskProjectTargetEmbed = {
  id?: string;
  project_id?: string;
  task_scenario_id?: number | string | null;
  task_scenarios?: RawFleetTaskScenarioEmbed | RawFleetTaskScenarioEmbed[] | null;
  /** Some Fleet embeds alias the scenario join as task_scenario. */
  task_scenario?: RawFleetTaskScenarioEmbed | RawFleetTaskScenarioEmbed[] | null;
  task_projects?: {
    id?: string;
    name?: string | null;
    project_key?: string | null;
  } | null;
};

/** Shared Supabase select fragment for target + linked scenario user story. */
export const FLEET_TASK_PROJECT_TARGET_SCENARIO_SELECT =
  "id,project_id,task_scenario_id,task_scenarios(id,scenario_title,user_story),task_projects(id,name,project_key)";

function firstEmbed<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function parseScenarioId(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function scenarioFromRawTarget(
  target: RawFleetTaskProjectTargetEmbed | null | undefined,
): FleetTaskScenarioSnapshot {
  if (!target || typeof target !== "object") {
    return { taskScenarioId: null, scenarioTitle: null, userStory: null };
  }

  const scenarioEmbed =
    firstEmbed(target.task_scenarios) ?? firstEmbed(target.task_scenario);
  const taskScenarioId =
    parseScenarioId(target.task_scenario_id) ??
    parseScenarioId(scenarioEmbed?.id);

  const scenarioTitle = scenarioEmbed?.scenario_title?.trim()
    ? scenarioEmbed.scenario_title.trim()
    : null;
  const userStory = scenarioEmbed?.user_story?.trim()
    ? scenarioEmbed.user_story.trim()
    : null;

  return { taskScenarioId, scenarioTitle, userStory };
}
