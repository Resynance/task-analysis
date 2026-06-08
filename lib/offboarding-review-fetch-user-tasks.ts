import type { PrismaClient } from "@/generated/prisma/client";
import {
  ingestMissingOffboardingUserTasks,
  type IngestMissingOffboardingTasksResult,
} from "@/lib/offboarding-ingest-missing-tasks";
import {
  fetchAndSaveOffboardingUserFleetTasks,
  fleetExpertDashboardUrl,
  loadOffboardingFleetTasksFile,
  offboardingFleetTasksFilePath,
  type OffboardingFleetTasksFile,
} from "@/lib/offboarding-review-fleet-tasks";
import { refreshOffboardingExpertTaskStatsForUser } from "@/lib/offboarding-review";
import type { OffboardingReviewExpertTaskStatsSnapshot } from "@/lib/offboarding-review-shared";

export type OffboardingUserTasksFetchResult = {
  taskCount: number;
  ingestedCount: number;
  missingCount: number;
  fetchedAtIso: string;
  teamId: string | null;
  savedPath: string;
  fleetExpertUrl: string;
  tasks: OffboardingFleetTasksFile["tasks"];
  expertTaskStats: OffboardingReviewExpertTaskStatsSnapshot | null;
  expertTaskStatsError: string | null;
};

export type OffboardingUserTasksSyncResult = {
  ingest: IngestMissingOffboardingTasksResult;
  taskCount: number;
  ingestedCount: number;
  missingCount: number;
  fetchedAtIso: string | null;
  savedPath: string | null;
  fleetExpertUrl: string;
  expertTaskStats: OffboardingReviewExpertTaskStatsSnapshot | null;
  expertTaskStatsError: string | null;
};

/** Fetch Fleet eval tasks for a user and refresh expert task stats (metadata only, no DB ingest). */
export async function fetchOffboardingUserTasksAndStats(
  prisma: PrismaClient,
  input: {
    cookie: string;
    userId: string;
    displayName?: string | null;
    email?: string | null;
  },
): Promise<OffboardingUserTasksFetchResult> {
  const result = await fetchAndSaveOffboardingUserFleetTasks(prisma, input);

  let expertTaskStats: OffboardingReviewExpertTaskStatsSnapshot | null = null;
  let expertTaskStatsError: string | null = null;
  try {
    expertTaskStats = await refreshOffboardingExpertTaskStatsForUser({
      cookie: input.cookie,
      userId: input.userId,
    });
  } catch (error) {
    expertTaskStatsError =
      error instanceof Error
        ? error.message
        : "Failed to load average time per task from Fleet profile.";
  }

  return {
    taskCount: result.payload.taskCount,
    ingestedCount: result.payload.ingestedCount,
    missingCount: result.payload.missingCount,
    fetchedAtIso: result.payload.fetchedAtIso,
    teamId: result.payload.teamId,
    savedPath: result.savedPath,
    fleetExpertUrl: result.fleetExpertUrl,
    tasks: result.payload.tasks,
    expertTaskStats,
    expertTaskStatsError,
  };
}

/** Retrieve production tasks from Fleet, ingest into the prompt library, refresh fleet-tasks JSON and expert stats. */
export async function syncOffboardingUserTasksAndStats(
  prisma: PrismaClient,
  input: {
    cookie: string;
    userId: string;
    displayName?: string | null;
    email?: string | null;
  },
): Promise<OffboardingUserTasksSyncResult> {
  const ingest = await ingestMissingOffboardingUserTasks(prisma, input);

  const saved = loadOffboardingFleetTasksFile(input.userId);

  let expertTaskStats: OffboardingReviewExpertTaskStatsSnapshot | null = null;
  let expertTaskStatsError: string | null = null;
  try {
    expertTaskStats = await refreshOffboardingExpertTaskStatsForUser({
      cookie: input.cookie,
      userId: input.userId,
    });
  } catch (error) {
    expertTaskStatsError =
      error instanceof Error
        ? error.message
        : "Failed to load average time per task from Fleet profile.";
  }

  return {
    ingest,
    taskCount: saved?.taskCount ?? 0,
    ingestedCount: saved?.ingestedCount ?? 0,
    missingCount: saved?.missingCount ?? 0,
    fetchedAtIso: saved?.fetchedAtIso ?? null,
    savedPath: saved ? offboardingFleetTasksFilePath(input.userId) : null,
    fleetExpertUrl: fleetExpertDashboardUrl(input.userId),
    expertTaskStats,
    expertTaskStatsError,
  };
}
