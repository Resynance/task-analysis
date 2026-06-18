import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import { fleetExpertDashboardUrl } from "@/lib/offboarding-review-fleet-tasks";
import { FLEET_RECENT_TASKS_LIMIT } from "@/lib/fleet-user-recent-tasks";
import {
  fetchEvalTasksWithHistoryByRefs,
  fetchRecentEvalTasksWithHistory,
  type FleetRecentTaskSummary,
} from "@/lib/fleet-user-recent-tasks";
import { uniqueRelevantTaskIds } from "@/lib/offboarding-review-flagged-authenticity-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";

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

function fleetClientOptions(cookie: string): {
  opts: FleetSupabaseClientOptions;
  teamId: string | null;
} {
  const apiConfig = loadOffboardingFleetApiConfig();
  const accessToken = resolveFleetAccessToken({
    cookie,
    supabaseRef: apiConfig.supabaseRef,
    cookieOnly: true,
  });
  return {
    opts: { config: toFleetSupabaseConfig(apiConfig), accessToken },
    teamId: apiConfig.teamId,
  };
}

export function mergeRecentTasksPrioritizingFlagged(
  flagged: FleetRecentTaskSummary[],
  standard: FleetRecentTaskSummary[],
  maxTasks = FLEET_RECENT_TASKS_LIMIT,
): FleetRecentTaskSummary[] {
  const seen = new Set<string>();
  const out: FleetRecentTaskSummary[] = [];
  for (const task of flagged) {
    const key = task.id.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(task);
  }
  for (const task of standard) {
    if (out.length >= maxTasks) break;
    const key = task.id.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(task);
  }
  return out;
}

export async function fetchOffboardingUserRecentTasksForFeedbackAnalysis(input: {
  cookie: string;
  userId: string;
  displayName?: string | null;
  email?: string | null;
  relevantTaskIds?: string[];
  maxTasks?: number;
  /** When true, include staging/bugged/etc. tasks — not just production lifecycle. */
  anyLifecycle?: boolean;
}): Promise<{
  tasks: FleetRecentTaskSummary[];
  flaggedTaskCount: number;
  fetchedAtIso: string;
  fleetExpertUrl: string;
}> {
  const maxTasks = input.maxTasks ?? FLEET_RECENT_TASKS_LIMIT;
  const { opts, teamId } = fleetClientOptions(input.cookie);
  const refs = uniqueRelevantTaskIds(input.relevantTaskIds ?? []);

  const flagged =
    refs.length > 0 ? await fetchEvalTasksWithHistoryByRefs(opts, refs) : [];
  const standard = await fetchRecentEvalTasksWithHistory(opts, input.userId, maxTasks, {
    anyLifecycle: input.anyLifecycle === true,
  });
  const tasks = mergeRecentTasksPrioritizingFlagged(flagged, standard, maxTasks);

  return {
    tasks,
    flaggedTaskCount: flagged.length,
    fetchedAtIso: new Date().toISOString(),
    fleetExpertUrl: fleetExpertDashboardUrl(input.userId),
  };
}

export async function fetchOffboardingUserRecentTasks(input: {
  cookie: string;
  userId: string;
  displayName?: string | null;
  email?: string | null;
  relevantTaskIds?: string[];
}): Promise<OffboardingRecentTasksResult> {
  const { teamId } = fleetClientOptions(input.cookie);
  const loaded = await fetchOffboardingUserRecentTasksForFeedbackAnalysis(input);

  return {
    userId: input.userId,
    displayName: input.displayName ?? null,
    email: input.email ?? null,
    fetchedAtIso: loaded.fetchedAtIso,
    teamId,
    taskCount: loaded.tasks.length,
    fleetExpertUrl: loaded.fleetExpertUrl,
    tasks: loaded.tasks,
  };
}
