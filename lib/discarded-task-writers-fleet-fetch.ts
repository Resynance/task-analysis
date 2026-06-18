import type { PrismaClient } from "@/generated/prisma/client";
import { upsertImportedPromptTaskRows } from "@/lib/dataset/import-prompts-json";
import {
  DISCARDED_WRITERS_FLEET_PROJECT_IDS,
  discardedWritersProjectAliasKeys,
  type DiscardedTaskWritersProjectAuthor,
} from "@/lib/discarded-task-writers-report";
import { fleetTaskToImportedPromptRow } from "@/lib/offboarding-fleet-task-row";
import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import {
  fetchBestEvalVersionsByTaskIds,
  flattenFleetUserEvalTaskDetail,
  mergeFleetVersionIntoTaskDetail,
  USER_TASK_INGEST_SELECT,
  type FleetUserEvalTaskDetailRow,
} from "@/lib/fleet-user-eval-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";
import type { ProjectFilter } from "@/lib/task-project";
import { buildDiscardedWritersDisplayNames } from "@/lib/discarded-writers-display-names";
import { syncUsersFromPromptImportRows } from "@/lib/users-json-sync";

export type DiscardedWritersFleetFetchResult = {
  fleetProjectIds: string[];
  tasksFetched: number;
  synced: number;
  skipped: number;
  usersAdded: number;
  usersUpdated: number;
  discoveredAuthors: DiscardedTaskWritersProjectAuthor[];
};

function fleetProjectIdsForFilter(projectFilter: ProjectFilter): string[] {
  const aliases = discardedWritersProjectAliasKeys(projectFilter);
  if (!aliases) return [];

  const ids = new Set<string>();
  for (const alias of aliases) {
    for (const fleetId of DISCARDED_WRITERS_FLEET_PROJECT_IDS[alias] ?? []) {
      ids.add(fleetId);
    }
  }
  return [...ids];
}

async function supabaseGet<T>(url: string, opts: FleetSupabaseClientOptions): Promise<T> {
  const res = await fetch(url, {
    headers: {
      accept: "application/json",
      apikey: opts.config.anonKey,
      authorization: `Bearer ${opts.accessToken}`,
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Supabase GET ${res.status}: ${body.slice(0, 400)}`);
  }
  return (await res.json()) as T;
}

async function fetchFleetTaskPageForProject(
  opts: FleetSupabaseClientOptions,
  input: {
    fleetProjectId: string;
    createdSinceIso: string;
    limit: number;
    offset: number;
    lifecycleStatus?: string;
  },
): Promise<FleetUserEvalTaskDetailRow[]> {
  const select = `${USER_TASK_INGEST_SELECT},eval_task_projects!inner(project_id)`;
  const lifecycleFilter = input.lifecycleStatus
    ? `&task_lifecycle_status=eq.${encodeURIComponent(input.lifecycleStatus)}`
    : "";
  const url =
    `${opts.config.restBase}/eval_tasks?` +
    `select=${encodeURIComponent(select)}` +
    lifecycleFilter +
    `&created_at=gte.${encodeURIComponent(input.createdSinceIso)}` +
    `&eval_task_projects.project_id=eq.${encodeURIComponent(input.fleetProjectId)}` +
    `&order=created_at.desc` +
    `&limit=${input.limit}` +
    `&offset=${input.offset}`;

  const page = await supabaseGet<unknown[]>(url, opts);
  return page.map((row) => flattenFleetUserEvalTaskDetail(row as never));
}

async function fetchAllFleetTasksForProject(
  opts: FleetSupabaseClientOptions,
  input: { fleetProjectId: string; createdSince: Date; lifecycleStatus?: string },
  pageSize = 200,
): Promise<FleetUserEvalTaskDetailRow[]> {
  const createdSinceIso = input.createdSince.toISOString();
  const all: FleetUserEvalTaskDetailRow[] = [];
  let offset = 0;
  for (;;) {
    const page = await fetchFleetTaskPageForProject(opts, {
      fleetProjectId: input.fleetProjectId,
      createdSinceIso,
      lifecycleStatus: input.lifecycleStatus,
      limit: pageSize,
      offset,
    });
    all.push(...page);
    if (page.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}

export async function fetchAllDiscardedFleetTasksForProject(
  opts: FleetSupabaseClientOptions,
  input: { fleetProjectId: string; createdSince: Date },
  pageSize = 200,
): Promise<FleetUserEvalTaskDetailRow[]> {
  return fetchAllFleetTasksForProject(
    opts,
    { ...input, lifecycleStatus: "discarded" },
    pageSize,
  );
}

/** Fleet tasks for a project in a date range — any lifecycle status. */
export async function fetchAllFleetTasksForWritersProject(
  opts: FleetSupabaseClientOptions,
  input: { projectFilter: ProjectFilter; createdSince: Date; createdUntil?: Date },
  pageSize = 200,
): Promise<FleetUserEvalTaskDetailRow[]> {
  const fleetProjectIds = fleetProjectIdsForFilter(input.projectFilter);
  if (fleetProjectIds.length === 0) return [];

  const taskById = new Map<string, FleetUserEvalTaskDetailRow>();
  for (const fleetProjectId of fleetProjectIds) {
    const tasks = await fetchAllFleetTasksForProject(opts, {
      fleetProjectId,
      createdSince: input.createdSince,
    });
    for (const task of tasks) {
      taskById.set(task.id.trim().toLowerCase(), task);
    }
  }

  const createdUntilMs = input.createdUntil?.getTime();
  return [...taskById.values()].filter((task) => {
    if (!createdUntilMs) return true;
    const createdMs = Date.parse(task.created_at ?? "");
    return Number.isFinite(createdMs) && createdMs <= createdUntilMs;
  });
}

async function enrichTasksWithVersionPrompts(
  opts: FleetSupabaseClientOptions,
  tasks: FleetUserEvalTaskDetailRow[],
): Promise<FleetUserEvalTaskDetailRow[]> {
  const needsPrompt = tasks.filter((task) => !task.prompt?.trim());
  if (needsPrompt.length === 0) return tasks;

  const versions = await fetchBestEvalVersionsByTaskIds(
    opts,
    needsPrompt.map((task) => task.id),
  );
  if (versions.size === 0) return tasks;

  return tasks.map((task) => {
    if (task.prompt?.trim()) return task;
    const version = versions.get(task.id.trim().toLowerCase());
    if (!version) return task;
    return mergeFleetVersionIntoTaskDetail(task, version);
  });
}

export async function ingestDiscardedFleetTasksForWritersProject(
  prisma: PrismaClient,
  input: {
    cookie: string;
    projectFilter: ProjectFilter;
    createdSince: Date;
    nameByUserId?: Map<string, string>;
  },
): Promise<DiscardedWritersFleetFetchResult> {
  const fleetProjectIds = fleetProjectIdsForFilter(input.projectFilter);
  if (fleetProjectIds.length === 0) {
    return {
      fleetProjectIds: [],
      tasksFetched: 0,
      synced: 0,
      skipped: 0,
      usersAdded: 0,
      usersUpdated: 0,
      discoveredAuthors: [],
    };
  }

  const apiConfig = loadOffboardingFleetApiConfig();
  const config = toFleetSupabaseConfig(apiConfig);
  const teamId = apiConfig.teamId?.trim() ?? null;
  const fleetOpts = {
    config,
    accessToken: resolveFleetAccessToken({
      cookie: input.cookie,
      supabaseRef: apiConfig.supabaseRef,
      cookieOnly: true,
    }),
  };

  const taskById = new Map<string, FleetUserEvalTaskDetailRow>();
  for (const fleetProjectId of fleetProjectIds) {
    const tasks = await fetchAllDiscardedFleetTasksForProject(fleetOpts, {
      fleetProjectId,
      createdSince: input.createdSince,
    });
    for (const task of tasks) {
      taskById.set(task.id.trim().toLowerCase(), task);
    }
  }

  const tasks = await enrichTasksWithVersionPrompts(fleetOpts, [...taskById.values()]);
  const authorUserIds = [
    ...new Set(
      tasks
        .map((task) => task.createdBy?.trim().toLowerCase())
        .filter((userId): userId is string => Boolean(userId)),
    ),
  ];
  const nameByUserId = await buildDiscardedWritersDisplayNames(prisma, {
    userIds: authorUserIds,
    base: input.nameByUserId,
    cookie: input.cookie,
  });

  const importRows = [];
  const authorByUserId = new Map<string, DiscardedTaskWritersProjectAuthor>();

  for (const task of tasks) {
    const userId = (task.createdBy?.trim() || "").toLowerCase();
    if (!userId) continue;

    const displayName = nameByUserId.get(userId) ?? null;
    const imported = fleetTaskToImportedPromptRow(task, {
      userId,
      displayName,
      email: null,
      teamId,
    });
    if (!imported) continue;
    importRows.push(imported);

    if (!authorByUserId.has(userId)) {
      authorByUserId.set(userId, {
        userId,
        displayName: displayName ?? userId,
        email: null,
      });
    }
  }

  if (importRows.length === 0) {
    return {
      fleetProjectIds,
      tasksFetched: tasks.length,
      synced: 0,
      skipped: 0,
      usersAdded: 0,
      usersUpdated: 0,
      discoveredAuthors: [...authorByUserId.values()],
    };
  }

  const upsert = await upsertImportedPromptTaskRows(prisma, importRows);
  const userSync = syncUsersFromPromptImportRows(importRows);

  return {
    fleetProjectIds,
    tasksFetched: tasks.length,
    synced: upsert.synced,
    skipped: upsert.skipped,
    usersAdded: userSync.added,
    usersUpdated: userSync.updated,
    discoveredAuthors: [...authorByUserId.values()],
  };
}
