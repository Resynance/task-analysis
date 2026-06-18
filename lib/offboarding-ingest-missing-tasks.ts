import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import {
  loadPromptIngestLookup,
  resolveFleetTaskIngestStatus,
  type PromptIngestLookup,
} from "@/lib/offboarding-fleet-task-ingest";
import { fleetTaskToImportedPromptRow } from "@/lib/offboarding-fleet-task-row";
import { fetchAndSaveOffboardingUserFleetTasks } from "@/lib/offboarding-review-fleet-tasks";
import type { ImportedPromptTaskRow } from "@/lib/dataset/import-prompts-json";
import { upsertImportedPromptTaskRows } from "@/lib/dataset/import-prompts-json";
import {
  fetchAllEvalTasksForUserIngest,
  fetchBestEvalVersionsByTaskIds,
  mergeFleetVersionIntoTaskDetail,
  enrichFleetUserEvalTasksWithWriterNotes,
  type FleetUserEvalTaskDetailRow,
} from "@/lib/fleet-user-eval-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import { isProductionTaskLifecycleStatus } from "@/lib/task-lifecycle";
import { envMatchesFilter, type EnvFilter } from "@/lib/task-environment";
import { syncUsersFromPromptImportRows } from "@/lib/users-json-sync";
import type { PrismaClient } from "@/generated/prisma/client";
import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";

export type IngestMissingOffboardingTasksResult = {
  missingFound: number;
  alreadyIngested: number;
  synced: number;
  skipped: number;
  skippedNonProduction: number;
  usersAdded: number;
  usersUpdated: number;
  message: string;
};

export type BulkIngestMissingOffboardingUserResult = {
  userId: string;
  displayName: string | null;
  email: string | null;
  ok: boolean;
  error: string | null;
  result: IngestMissingOffboardingTasksResult | null;
};

export type BulkIngestMissingOffboardingTasksResult = {
  userCount: number;
  usersProcessed: number;
  usersFailed: number;
  usersWithSync: number;
  totalSynced: number;
  totalSkipped: number;
  totalMissingFound: number;
  usersAdded: number;
  usersUpdated: number;
  message: string;
  users: BulkIngestMissingOffboardingUserResult[];
};

async function enrichProductionTasksWithVersionPrompts(
  opts: Parameters<typeof fetchBestEvalVersionsByTaskIds>[0],
  tasks: FleetUserEvalTaskDetailRow[],
  options?: { includeNonProduction?: boolean },
): Promise<FleetUserEvalTaskDetailRow[]> {
  const needsPrompt = tasks.filter((task) => {
    if (
      !options?.includeNonProduction &&
      !isProductionTaskLifecycleStatus(task.task_lifecycle_status)
    ) {
      return false;
    }
    return !task.prompt?.trim();
  });
  if (needsPrompt.length === 0) return tasks;

  const versions = await fetchBestEvalVersionsByTaskIds(
    opts,
    needsPrompt.map((t) => t.id),
  );
  if (versions.size === 0) return tasks;

  return tasks.map((task) => {
    if (task.prompt?.trim()) return task;
    const version = versions.get(task.id.trim().toLowerCase());
    if (!version) return task;
    return mergeFleetVersionIntoTaskDetail(task, version);
  });
}

async function ingestMissingOffboardingUserTasksWithLookup(
  prisma: PrismaClient,
  fleetOpts: FleetSupabaseClientOptions,
  teamId: string | null,
  ingestLookup: PromptIngestLookup,
  input: {
    cookie: string;
    userId: string;
    displayName?: string | null;
    email?: string | null;
    includeNonProduction?: boolean;
    /** When set, only import tasks whose Fleet project slug matches (lowercase). */
    projectKeyFilter?: string;
    /** When set, import tasks whose Fleet project slug is in this list (lowercase). */
    projectKeyFilters?: string[];
    /** When set, only import tasks with Fleet `created_at` on or after this instant. */
    createdSince?: Date;
    /** When set, only import tasks whose `env_key` matches. */
    envFilter?: EnvFilter;
  },
): Promise<{
  result: IngestMissingOffboardingTasksResult;
  ingestLookup: PromptIngestLookup;
}> {
  const includeNonProduction = input.includeNonProduction === true;
  const projectKeyFilters = new Set(
    (input.projectKeyFilters?.length
      ? input.projectKeyFilters
      : input.projectKeyFilter
        ? [input.projectKeyFilter]
        : []
    )
      .map((key) => key.trim().toLowerCase())
      .filter(Boolean),
  );
  const createdSinceMs = input.createdSince?.getTime() ?? null;
  let fleetTasks = await fetchAllEvalTasksForUserIngest(fleetOpts, input.userId);
  if (createdSinceMs != null) {
    fleetTasks = fleetTasks.filter((task) => {
      const created = task.created_at?.trim();
      if (!created) return false;
      const ms = Date.parse(created);
      return Number.isFinite(ms) && ms >= createdSinceMs;
    });
  }
  fleetTasks = await enrichProductionTasksWithVersionPrompts(fleetOpts, fleetTasks, {
    includeNonProduction,
  });
  fleetTasks = await enrichFleetUserEvalTasksWithWriterNotes(fleetOpts, fleetTasks);

  const displayName = input.displayName ?? null;
  const email = input.email ?? null;

  let alreadyIngested = 0;
  let skippedNonProduction = 0;
  let missingFound = 0;
  const importRows: ImportedPromptTaskRow[] = [];

  for (const task of fleetTasks) {
    const status = resolveFleetTaskIngestStatus(task, ingestLookup);
    const wasIngested = status.ingestStatus === "ingested";

    if (
      !includeNonProduction &&
      !isProductionTaskLifecycleStatus(task.task_lifecycle_status)
    ) {
      if (!wasIngested) skippedNonProduction += 1;
      continue;
    }

    const imported = fleetTaskToImportedPromptRow(task, {
      userId: input.userId,
      displayName,
      email,
      teamId,
    });
    if (!imported) continue;
    if (
      projectKeyFilters.size > 0 &&
      !projectKeyFilters.has(imported.projectKey.toLowerCase())
    ) {
      continue;
    }

    if (input.envFilter && !envMatchesFilter(task.env_key, input.envFilter)) {
      continue;
    }

    if (wasIngested) {
      alreadyIngested += 1;
    } else {
      missingFound += 1;
    }
    importRows.push(imported);
  }

  let synced = 0;
  let skipped = 0;
  let usersAdded = 0;
  let usersUpdated = 0;
  let nextLookup = ingestLookup;

  if (importRows.length > 0) {
    const upsert = await upsertImportedPromptTaskRows(prisma, importRows);
    synced = upsert.synced;
    skipped = upsert.skipped;
    const userSync = syncUsersFromPromptImportRows(importRows);
    usersAdded = userSync.added;
    usersUpdated = userSync.updated;
    if (synced > 0) {
      nextLookup = await loadPromptIngestLookup(prisma);
    }
  }

  // Always refresh fleet-tasks JSON — extended authenticity and exports read
  // QA metadata (hasQaFeedback) from this cache, not only ingested production rows.
  await fetchAndSaveOffboardingUserFleetTasks(prisma, {
    cookie: input.cookie,
    userId: input.userId,
    displayName,
    email,
  });

  let message: string;
  const taskNoun = includeNonProduction ? "task(s)" : "production task(s)";

  if (importRows.length === 0) {
    message = `No ${taskNoun} to ingest.`;
    if (alreadyIngested > 0) {
      message = `All Fleet ${taskNoun} already in the local prompt library (${alreadyIngested} matched).`;
    }
    if (skippedNonProduction > 0) {
      message += ` ${skippedNonProduction} missing non-production task(s) were skipped.`;
    }
  } else {
    message = `Synced ${synced} ${taskNoun} into the prompt library.`;
    if (missingFound > 0 && alreadyIngested > 0) {
      message = `Ingested ${missingFound} new and refreshed ${alreadyIngested} existing ${taskNoun}.`;
    } else if (missingFound > 0) {
      message = `Ingested ${missingFound} missing ${taskNoun} into the prompt library.`;
    } else if (alreadyIngested > 0) {
      message = `Refreshed ${alreadyIngested} existing ${taskNoun} with Fleet metadata.`;
    }
    if (skipped > 0) {
      message += ` ${skipped} skipped (empty prompt text).`;
    }
    if (skippedNonProduction > 0) {
      message += ` ${skippedNonProduction} missing non-production task(s) were not imported.`;
    }
    if (usersAdded > 0 || usersUpdated > 0) {
      message += ` Updated users.json (${usersAdded} added, ${usersUpdated} updated).`;
    }
  }

  return {
    result: {
      missingFound,
      alreadyIngested,
      synced,
      skipped,
      skippedNonProduction,
      usersAdded,
      usersUpdated,
      message,
    },
    ingestLookup: nextLookup,
  };
}

export async function ingestMissingOffboardingUserTasks(
  prisma: PrismaClient,
  input: {
    cookie: string;
    userId: string;
    displayName?: string | null;
    email?: string | null;
    includeNonProduction?: boolean;
    projectKeyFilter?: string;
    projectKeyFilters?: string[];
    createdSince?: Date;
    envFilter?: EnvFilter;
  },
): Promise<IngestMissingOffboardingTasksResult> {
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

  const ingestLookup = await loadPromptIngestLookup(prisma);
  const { result } = await ingestMissingOffboardingUserTasksWithLookup(
    prisma,
    fleetOpts,
    teamId,
    ingestLookup,
    input,
  );
  return result;
}

export async function ingestMissingOffboardingTasksForUsers(
  prisma: PrismaClient,
  input: {
    cookie: string;
    includeNonProduction?: boolean;
    projectKeyFilter?: string;
    projectKeyFilters?: string[];
    createdSince?: Date;
    envFilter?: EnvFilter;
    users: Array<{
      userId: string;
      displayName?: string | null;
      email?: string | null;
    }>;
  },
): Promise<BulkIngestMissingOffboardingTasksResult> {
  const uniqueUsers = new Map<
    string,
    { userId: string; displayName: string | null; email: string | null }
  >();
  for (const user of input.users) {
    const userId = user.userId.trim();
    if (!userId || uniqueUsers.has(userId.toLowerCase())) continue;
    uniqueUsers.set(userId.toLowerCase(), {
      userId,
      displayName: user.displayName?.trim() || null,
      email: user.email?.trim().toLowerCase() || null,
    });
  }

  const users = [...uniqueUsers.values()];
  if (users.length === 0) {
    return {
      userCount: 0,
      usersProcessed: 0,
      usersFailed: 0,
      usersWithSync: 0,
      totalSynced: 0,
      totalSkipped: 0,
      totalMissingFound: 0,
      usersAdded: 0,
      usersUpdated: 0,
      message: "No matched Fleet users to ingest.",
      users: [],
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

  let ingestLookup = await loadPromptIngestLookup(prisma);
  const perUser: BulkIngestMissingOffboardingUserResult[] = [];
  let usersFailed = 0;
  let usersWithSync = 0;
  let totalSynced = 0;
  let totalSkipped = 0;
  let totalMissingFound = 0;
  let usersAdded = 0;
  let usersUpdated = 0;

  for (const user of users) {
    try {
      const { result, ingestLookup: nextLookup } =
        await ingestMissingOffboardingUserTasksWithLookup(
          prisma,
          fleetOpts,
          teamId,
          ingestLookup,
          {
            cookie: input.cookie,
            userId: user.userId,
            displayName: user.displayName,
            email: user.email,
            includeNonProduction: input.includeNonProduction,
            projectKeyFilter: input.projectKeyFilter,
            projectKeyFilters: input.projectKeyFilters,
            createdSince: input.createdSince,
            envFilter: input.envFilter,
          },
        );
      ingestLookup = nextLookup;
      totalSynced += result.synced;
      totalSkipped += result.skipped;
      totalMissingFound += result.missingFound;
      usersAdded += result.usersAdded;
      usersUpdated += result.usersUpdated;
      if (result.synced > 0) usersWithSync += 1;
      perUser.push({
        userId: user.userId,
        displayName: user.displayName,
        email: user.email,
        ok: true,
        error: null,
        result,
      });
    } catch (error) {
      usersFailed += 1;
      perUser.push({
        userId: user.userId,
        displayName: user.displayName,
        email: user.email,
        ok: false,
        error: error instanceof Error ? error.message : "Ingest failed",
        result: null,
      });
    }
  }

  const usersProcessed = users.length - usersFailed;
  const taskNoun = input.includeNonProduction ? "task(s)" : "production task(s)";
  let message = `Processed ${usersProcessed}/${users.length} user(s). Ingested ${totalSynced} missing ${taskNoun}.`;
  if (usersFailed > 0) {
    message += ` ${usersFailed} user(s) failed.`;
  }
  if (usersAdded > 0 || usersUpdated > 0) {
    message += ` Updated users.json (${usersAdded} added, ${usersUpdated} updated).`;
  }

  return {
    userCount: users.length,
    usersProcessed,
    usersFailed,
    usersWithSync,
    totalSynced,
    totalSkipped,
    totalMissingFound,
    usersAdded,
    usersUpdated,
    message,
    users: perUser,
  };
}
