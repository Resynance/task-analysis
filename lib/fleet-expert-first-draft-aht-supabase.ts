import "server-only";

import {
  computeFirstDraftAhtByEnvironment,
  type FleetExpertFirstDraftAhtBucket,
  type FleetExpertFirstDraftAhtSample,
} from "@/lib/fleet-expert-first-draft-aht";
import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";
import {
  fetchAllEvalTasksForUser,
  fetchFirstDraftVersionsByTaskIds,
} from "@/lib/fleet-user-eval-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";

function buildFirstDraftSamples(
  tasks: Awaited<ReturnType<typeof fetchAllEvalTasksForUser>>,
  firstDraftByTaskId: Map<
    string,
    { envKey: string | null; creationTimeSeconds: number }
  >,
): FleetExpertFirstDraftAhtSample[] {
  const samples: FleetExpertFirstDraftAhtSample[] = [];

  for (const task of tasks) {
    const firstDraft = firstDraftByTaskId.get(task.id.toLowerCase());
    if (!firstDraft) continue;

    samples.push({
      taskId: task.id,
      envKey: firstDraft.envKey ?? task.env_key,
      projectKey: task.project_key,
      projectName: task.project_name,
      creationTimeSeconds: firstDraft.creationTimeSeconds,
    });
  }

  return samples;
}

export async function fetchFleetExpertFirstDraftAhtByEnvironment(
  opts: FleetSupabaseClientOptions,
  userId: string,
): Promise<FleetExpertFirstDraftAhtBucket[]> {
  const tasks = await fetchAllEvalTasksForUser(opts, userId);
  if (tasks.length === 0) return [];

  const firstDraftByTaskId = await fetchFirstDraftVersionsByTaskIds(
    opts,
    tasks.map((task) => task.id),
  );
  const samples = buildFirstDraftSamples(tasks, firstDraftByTaskId);
  return computeFirstDraftAhtByEnvironment(samples);
}

export async function fetchFleetExpertFirstDraftAhtByEnvironmentForUser(input: {
  cookie: string;
  userId: string;
}): Promise<FleetExpertFirstDraftAhtBucket[]> {
  const config = loadOffboardingFleetApiConfig();
  const accessToken = resolveFleetAccessToken({
    cookie: input.cookie,
    supabaseRef: config.supabaseRef,
    cookieOnly: true,
  });

  return fetchFleetExpertFirstDraftAhtByEnvironment(
    {
      config: toFleetSupabaseConfig(config),
      accessToken,
    },
    input.userId,
  );
}

