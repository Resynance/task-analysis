import { isValidAuthorDisplayName } from "@/lib/author-display";
import {
  fetchAllFleetTasksForWritersProject,
} from "@/lib/discarded-task-writers-fleet-fetch";
import { isHighRevisionCount } from "@/lib/discarded-task-writers-revisions";
import { fetchRevisionCountsFromFleet } from "@/lib/discarded-task-writers-revisions-server";
import type { DiscardedTaskSample } from "@/lib/discarded-task-writers-types";
import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import type { FleetUserEvalTaskDetailRow } from "@/lib/fleet-user-eval-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import { getEnvironmentLabel } from "@/lib/task-environment";
import type { ProjectFilter } from "@/lib/task-project";
import { taskLifecycleFilterShortLabel } from "@/lib/task-lifecycle-filter";

type AuthorBucket = {
  displayName: string;
  email: string | null;
  discardedTasks: DiscardedTaskSample[];
  highRevisionTasks: DiscardedTaskSample[];
};

function fleetTaskToHighRevisionSample(
  task: FleetUserEvalTaskDetailRow,
  revisionCount: number,
  nameByUserId: Map<string, string>,
): DiscardedTaskSample | null {
  const createdAt = task.created_at?.trim();
  if (!createdAt) return null;

  const lifecycleStatus = task.task_lifecycle_status?.trim() ?? null;
  return {
    promptId: task.id,
    sourceKey: task.key?.trim() || task.id,
    envKey: task.env_key,
    envLabel: getEnvironmentLabel(task.env_key),
    lifecycleLabel: lifecycleStatus
      ? taskLifecycleFilterShortLabel(lifecycleStatus)
      : "No status (legacy)",
    createdAtIso: new Date(createdAt).toISOString(),
    sourceCreatedIso: createdAt,
    revisionCount,
    highRevision: true,
  };
}

function resolveFleetAuthorDisplayName(
  userId: string,
  nameByUserId: Map<string, string>,
): string {
  const fromUsers = nameByUserId.get(userId.toLowerCase());
  if (isValidAuthorDisplayName(fromUsers)) return fromUsers!.trim();
  return userId;
}

function highRevisionTaskKey(task: DiscardedTaskSample): string {
  return (task.sourceKey ?? task.promptId).trim().toLowerCase();
}

export async function supplementHighRevisionTasksFromFleet(
  byAuthor: Map<string, AuthorBucket>,
  totals: { totalHighRevisionTasksInWindow: number },
  input: {
    cookie: string;
    projectFilter: ProjectFilter;
    windowStart: Date;
    windowEnd: Date;
    nameByUserId: Map<string, string>;
  },
): Promise<void> {
  const cookie = input.cookie.trim();
  if (!cookie) return;

  const apiConfig = loadOffboardingFleetApiConfig();
  const fleetOpts = {
    config: toFleetSupabaseConfig(apiConfig),
    accessToken: resolveFleetAccessToken({
      cookie,
      supabaseRef: apiConfig.supabaseRef,
      cookieOnly: true,
    }),
  };

  const fleetTasks = await fetchAllFleetTasksForWritersProject(fleetOpts, {
    projectFilter: input.projectFilter,
    createdSince: input.windowStart,
    createdUntil: input.windowEnd,
  });
  if (fleetTasks.length === 0) return;

  const revisionCounts = await fetchRevisionCountsFromFleet(
    cookie,
    fleetTasks.map((task) => task.id),
  );

  const knownHighRevisionKeys = new Set<string>();
  for (const bucket of byAuthor.values()) {
    for (const task of bucket.highRevisionTasks) {
      knownHighRevisionKeys.add(highRevisionTaskKey(task));
    }
  }

  for (const task of fleetTasks) {
    const taskId = task.id.trim().toLowerCase();
    const revisionCount = revisionCounts.get(taskId) ?? task.versionNo ?? null;
    if (!isHighRevisionCount(revisionCount)) continue;

    const sample = fleetTaskToHighRevisionSample(task, revisionCount!, input.nameByUserId);
    if (!sample) continue;

    const dedupeKey = highRevisionTaskKey(sample);
    if (knownHighRevisionKeys.has(dedupeKey)) continue;
    knownHighRevisionKeys.add(dedupeKey);

    const authorKey = task.createdBy?.trim().toLowerCase();
    if (!authorKey) continue;

    const bucket = byAuthor.get(authorKey) ?? {
      displayName: resolveFleetAuthorDisplayName(authorKey, input.nameByUserId),
      email: null,
      discardedTasks: [],
      highRevisionTasks: [],
    };
    bucket.highRevisionTasks.push(sample);
    byAuthor.set(authorKey, bucket);
    totals.totalHighRevisionTasksInWindow += 1;
  }
}
