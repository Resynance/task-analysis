import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import {
  fleetTaskIdFromPromptMeta,
  revisionCountFromPromptMeta,
} from "@/lib/discarded-task-writers-revisions";
import { fetchMaxVersionNoByTaskIds } from "@/lib/fleet-user-eval-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import type { PromptLibraryMetaRow } from "@/lib/prompt-library-page";

export async function fetchRevisionCountsFromFleet(
  cookie: string,
  taskIds: string[],
): Promise<Map<string, number>> {
  const apiConfig = loadOffboardingFleetApiConfig();
  const config = toFleetSupabaseConfig(apiConfig);
  const accessToken = resolveFleetAccessToken({
    cookie: cookie.trim(),
    supabaseRef: apiConfig.supabaseRef,
    cookieOnly: true,
  });
  return fetchMaxVersionNoByTaskIds({ config, accessToken }, taskIds);
}

export async function resolveRevisionCountsForPromptMeta(
  rows: PromptLibraryMetaRow[],
  options?: { cookie?: string | null },
): Promise<Map<string, number | null>> {
  const counts = new Map<string, number | null>();
  const missingFleetIds: string[] = [];

  for (const row of rows) {
    const local = revisionCountFromPromptMeta(row);
    counts.set(row.id, local);
    if (local != null) continue;

    const fleetTaskId = fleetTaskIdFromPromptMeta(row);
    if (fleetTaskId) missingFleetIds.push(fleetTaskId);
  }

  const cookie = options?.cookie?.trim();
  if (!cookie || missingFleetIds.length === 0) return counts;

  const fleetCounts = await fetchRevisionCountsFromFleet(cookie, missingFleetIds);
  for (const row of rows) {
    if (counts.get(row.id) != null) continue;
    const fleetTaskId = fleetTaskIdFromPromptMeta(row)?.toLowerCase();
    if (!fleetTaskId) continue;
    const fromFleet = fleetCounts.get(fleetTaskId);
    if (fromFleet != null) counts.set(row.id, fromFleet);
  }

  return counts;
}
