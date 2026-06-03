import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import { fleetExpertDashboardUrl } from "@/lib/offboarding-review-fleet-tasks";
import {
  fetchRecentEvalTasksWithHistory,
  type FleetRecentTaskSummary,
} from "@/lib/fleet-user-recent-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";

export type OffboardingRecentTasksResult = {
  userId: string;
  displayName: string | null;
  email: string | null;
  fetchedAtIso: string;
  teamId: string | null;
  taskCount: number;
  fleetExpertUrl: string;
  tasks: FleetRecentTaskSummary[];
};

export async function fetchOffboardingUserRecentTasks(input: {
  cookie: string;
  userId: string;
  displayName?: string | null;
  email?: string | null;
}): Promise<OffboardingRecentTasksResult> {
  const apiConfig = loadOffboardingFleetApiConfig();
  const config = toFleetSupabaseConfig(apiConfig);

  const accessToken = resolveFleetAccessToken({
    cookie: input.cookie,
    supabaseRef: apiConfig.supabaseRef,
    cookieOnly: true,
  });

  const tasks = await fetchRecentEvalTasksWithHistory(
    { config, accessToken },
    input.userId,
  );

  return {
    userId: input.userId,
    displayName: input.displayName ?? null,
    email: input.email ?? null,
    fetchedAtIso: new Date().toISOString(),
    teamId: apiConfig.teamId,
    taskCount: tasks.length,
    fleetExpertUrl: fleetExpertDashboardUrl(input.userId),
    tasks,
  };
}
