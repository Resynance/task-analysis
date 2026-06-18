import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import {
  fleetProvidedFeedbackToImportRow,
  loadFeedbackIngestLookup,
  resolveFleetFeedbackIngestStatus,
  upsertFleetProvidedFeedbackImportRows,
  type FeedbackIngestLookup,
} from "@/lib/offboarding-fleet-feedback-ingest";
import { fetchAndSaveOffboardingUserFleetFeedback } from "@/lib/offboarding-review-fleet-feedback";
import { fetchAllUserProvidedQaFeedback } from "@/lib/fleet-user-provided-feedback";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import { envMatchesFilter, type EnvFilter } from "@/lib/task-environment";
import type { PrismaClient } from "@/generated/prisma/client";
import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";

export type IngestMissingOffboardingFeedbackResult = {
  missingFound: number;
  alreadyIngested: number;
  synced: number;
  skipped: number;
  skippedEmptyBody: number;
  skippedSystem: number;
  skippedOtherEnv: number;
  skippedOtherProject: number;
  message: string;
};

export type BulkIngestMissingOffboardingFeedbackUserResult = {
  userId: string;
  displayName: string | null;
  email: string | null;
  ok: boolean;
  error: string | null;
  result: IngestMissingOffboardingFeedbackResult | null;
};

export type BulkIngestMissingOffboardingFeedbackResult = {
  userCount: number;
  usersProcessed: number;
  usersFailed: number;
  usersWithSync: number;
  totalSynced: number;
  totalSkipped: number;
  totalMissingFound: number;
  message: string;
  users: BulkIngestMissingOffboardingFeedbackUserResult[];
};

async function ingestMissingOffboardingUserFeedbackWithLookup(
  prisma: PrismaClient,
  fleetOpts: FleetSupabaseClientOptions,
  lookup: FeedbackIngestLookup,
  input: {
    cookie: string;
    userId: string;
    displayName?: string | null;
    email?: string | null;
    envFilter?: EnvFilter;
    projectKeyFilters?: string[];
    createdSince?: Date;
  },
): Promise<{
  result: IngestMissingOffboardingFeedbackResult;
  lookup: FeedbackIngestLookup;
}> {
  const projectKeyFilterSet = new Set(
    (input.projectKeyFilters ?? [])
      .map((key) => key.trim().toLowerCase())
      .filter(Boolean),
  );
  const fleetRows = await fetchAllUserProvidedQaFeedback(
    fleetOpts,
    input.userId,
    {
      excludeSystem: true,
      createdAfter: input.createdSince?.toISOString(),
    },
  );

  const displayName = input.displayName ?? null;
  const email = input.email ?? null;
  const meta = { userId: input.userId, displayName, email };

  let alreadyIngested = 0;
  let missingFound = 0;
  let skippedEmptyBody = 0;
  let skippedSystem = 0;
  let skippedOtherEnv = 0;
  let skippedOtherProject = 0;
  const importRows = [];

  for (const row of fleetRows) {
    if (row.isSystem) {
      skippedSystem += 1;
      continue;
    }

    if (projectKeyFilterSet.size > 0) {
      const projectKey = (row.projectKey ?? "").trim().toLowerCase();
      if (!projectKey || !projectKeyFilterSet.has(projectKey)) {
        skippedOtherProject += 1;
        continue;
      }
    }

    if (input.envFilter && !envMatchesFilter(row.envKey, input.envFilter)) {
      skippedOtherEnv += 1;
      continue;
    }

    const status = resolveFleetFeedbackIngestStatus(row, lookup);
    const wasIngested = status.ingestStatus === "ingested";

    const imported = fleetProvidedFeedbackToImportRow(row, meta);
    if (!imported) {
      if (!wasIngested) skippedEmptyBody += 1;
      continue;
    }

    if (wasIngested) {
      alreadyIngested += 1;
    } else {
      missingFound += 1;
    }
    importRows.push(imported);
  }

  if (importRows.length === 0) {
    let message = "No QA feedback to ingest.";
    if (alreadyIngested > 0) {
      message = `All Fleet QA feedback already in the local library (${alreadyIngested} matched).`;
    }
    if (skippedEmptyBody > 0) {
      message += ` ${skippedEmptyBody} row(s) skipped with empty feedback text.`;
    }
    return {
      result: {
        missingFound: 0,
        alreadyIngested,
        synced: 0,
        skipped: 0,
        skippedEmptyBody,
        skippedSystem,
        skippedOtherEnv,
        skippedOtherProject,
        message,
      },
      lookup,
    };
  }

  const { synced, skipped } = await upsertFleetProvidedFeedbackImportRows(
    prisma,
    importRows,
  );

  let nextLookup = lookup;
  if (synced > 0) {
    nextLookup = await loadFeedbackIngestLookup(prisma);
  }

  await fetchAndSaveOffboardingUserFleetFeedback(prisma, {
    cookie: input.cookie,
    userId: input.userId,
    displayName,
    email,
  });

  let message = `Synced ${synced} QA feedback row(s) into the feedback library.`;
  if (missingFound > 0 && alreadyIngested > 0) {
    message = `Ingested ${missingFound} new and refreshed ${alreadyIngested} existing QA feedback row(s).`;
  } else if (missingFound > 0) {
    message = `Ingested ${missingFound} missing QA feedback row(s).`;
  } else if (alreadyIngested > 0) {
    message = `Refreshed ${alreadyIngested} existing QA feedback row(s) with Fleet metadata.`;
  }
  if (skipped > 0) {
    message += ` ${skipped} skipped (empty body).`;
  }
  if (skippedEmptyBody > 0) {
    message += ` ${skippedEmptyBody} missing row(s) had no feedback text.`;
  }
  if (skippedOtherEnv > 0) {
    message += ` ${skippedOtherEnv} row(s) skipped for other environments.`;
  }
  if (skippedOtherProject > 0) {
    message += ` ${skippedOtherProject} row(s) skipped for other projects.`;
  }

  return {
    result: {
      missingFound,
      alreadyIngested,
      synced,
      skipped,
      skippedEmptyBody,
      skippedSystem,
      skippedOtherEnv,
      skippedOtherProject,
      message,
    },
    lookup: nextLookup,
  };
}

export async function ingestMissingOffboardingUserFeedback(
  prisma: PrismaClient,
  input: {
    cookie: string;
    userId: string;
    displayName?: string | null;
    email?: string | null;
    envFilter?: EnvFilter;
    projectKeyFilters?: string[];
    createdSince?: Date;
  },
): Promise<IngestMissingOffboardingFeedbackResult> {
  const apiConfig = loadOffboardingFleetApiConfig();
  const config = toFleetSupabaseConfig(apiConfig);
  const fleetOpts = {
    config,
    accessToken: resolveFleetAccessToken({
      cookie: input.cookie,
      supabaseRef: apiConfig.supabaseRef,
      cookieOnly: true,
    }),
  };

  const lookup = await loadFeedbackIngestLookup(prisma);
  const { result } = await ingestMissingOffboardingUserFeedbackWithLookup(
    prisma,
    fleetOpts,
    lookup,
    input,
  );
  return result;
}

export async function ingestMissingOffboardingFeedbackForUsers(
  prisma: PrismaClient,
  input: {
    cookie: string;
    envFilter?: EnvFilter;
    projectKeyFilters?: string[];
    createdSince?: Date;
    users: Array<{
      userId: string;
      displayName?: string | null;
      email?: string | null;
    }>;
  },
): Promise<BulkIngestMissingOffboardingFeedbackResult> {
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
      message: "No matched Fleet users to ingest feedback for.",
      users: [],
    };
  }

  const apiConfig = loadOffboardingFleetApiConfig();
  const config = toFleetSupabaseConfig(apiConfig);
  const fleetOpts = {
    config,
    accessToken: resolveFleetAccessToken({
      cookie: input.cookie,
      supabaseRef: apiConfig.supabaseRef,
      cookieOnly: true,
    }),
  };

  let lookup = await loadFeedbackIngestLookup(prisma);
  const perUser: BulkIngestMissingOffboardingFeedbackUserResult[] = [];
  let usersFailed = 0;
  let usersWithSync = 0;
  let totalSynced = 0;
  let totalSkipped = 0;
  let totalMissingFound = 0;

  for (const user of users) {
    try {
      const { result, lookup: nextLookup } =
        await ingestMissingOffboardingUserFeedbackWithLookup(
          prisma,
          fleetOpts,
          lookup,
          {
            cookie: input.cookie,
            userId: user.userId,
            displayName: user.displayName,
            email: user.email,
            envFilter: input.envFilter,
            projectKeyFilters: input.projectKeyFilters,
            createdSince: input.createdSince,
          },
        );
      lookup = nextLookup;
      totalSynced += result.synced;
      totalSkipped += result.skipped;
      totalMissingFound += result.missingFound;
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
  let message = `Processed ${usersProcessed}/${users.length} user(s). Ingested ${totalSynced} QA feedback row(s).`;
  if (usersFailed > 0) {
    message += ` ${usersFailed} user(s) failed.`;
  }
  if (input.envFilter && input.envFilter !== "all") {
    message += " Filtered to the selected environment.";
  }

  return {
    userCount: users.length,
    usersProcessed,
    usersFailed,
    usersWithSync,
    totalSynced,
    totalSkipped,
    totalMissingFound,
    message,
    users: perUser,
  };
}
