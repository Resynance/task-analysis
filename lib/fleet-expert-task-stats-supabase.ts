import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import { problemCreationTimeSecondsFromMetadata } from "@/lib/fleet-expert-first-draft-aht";
import { fetchAllEvalTasksForUserWithPrompt } from "@/lib/fleet-user-eval-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import type { FleetExpertTaskStats } from "@/lib/fleet-expert-task-stats";
import { isProductionTaskLifecycleStatus } from "@/lib/task-lifecycle";

export { problemCreationTimeSecondsFromMetadata };

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export async function fetchFleetExpertTaskStatsFromSupabase(input: {
  cookie: string;
  userId: string;
}): Promise<FleetExpertTaskStats> {
  const config = loadOffboardingFleetApiConfig();
  const accessToken = resolveFleetAccessToken({
    cookie: input.cookie,
    supabaseRef: config.supabaseRef,
    cookieOnly: true,
  });
  const tasks = await fetchAllEvalTasksForUserWithPrompt(
    {
      config: toFleetSupabaseConfig(config),
      accessToken,
    },
    input.userId,
  );

  const creationTimes = tasks
    .map((task) => problemCreationTimeSecondsFromMetadata(task.metadata))
    .filter((value): value is number => value != null);

  if (creationTimes.length === 0) {
    throw new Error(
      "Could not derive average creation time from Fleet task metadata (missing problem_creation_time).",
    );
  }

  const productionCount = tasks.filter((task) =>
    isProductionTaskLifecycleStatus(task.task_lifecycle_status),
  ).length;

  return {
    totalSubmissions: tasks.length,
    tasksCompleted: productionCount > 0 ? productionCount : null,
    acceptanceRate: null,
    tasksNeedingReview: null,
    avgCreationTimeSeconds: average(creationTimes),
  };
}
