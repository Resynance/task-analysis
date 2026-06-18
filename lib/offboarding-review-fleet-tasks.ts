import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import {
  annotateFleetTasksWithIngestStatus,
  loadPromptIngestLookup,
  summarizeFleetTaskIngest,
  type FleetUserEvalTaskWithIngest,
} from "@/lib/offboarding-fleet-task-ingest";
import {
  fetchAllEvalTasksForUser,
  enrichFleetUserEvalTasksWithWriterNotes,
} from "@/lib/fleet-user-eval-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import type { PrismaClient } from "@/generated/prisma/client";

export type OffboardingFleetTasksFile = {
  userId: string;
  displayName: string | null;
  email: string | null;
  fetchedAtIso: string;
  teamId: string | null;
  taskCount: number;
  ingestedCount: number;
  missingCount: number;
  tasks: FleetUserEvalTaskWithIngest[];
};

const RELATIVE_DIR = "projects/offboarding-review/fleet-tasks";

function fleetTasksDir(): string {
  const configured = process.env.TASK_ANALYSIS_OFFBOARDING_FLEET_TASKS_DIR?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...RELATIVE_DIR.split("/"));
}

export function offboardingFleetTasksFilePath(userId: string): string {
  const safe = userId.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
  return path.join(fleetTasksDir(), `${safe}.json`);
}

export function loadOffboardingFleetTasksFile(
  userId: string,
): OffboardingFleetTasksFile | null {
  const file = offboardingFleetTasksFilePath(userId);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as OffboardingFleetTasksFile;
  } catch {
    return null;
  }
}

function saveOffboardingFleetTasksFile(payload: OffboardingFleetTasksFile): string {
  const file = offboardingFleetTasksFilePath(payload.userId);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return file;
}

export function fleetExpertDashboardUrl(userId: string): string {
  const { dashboardOrigin } = loadOffboardingFleetApiConfig();
  return `${dashboardOrigin}/dashboard/data/experts/${encodeURIComponent(userId)}`;
}

export async function fetchAndSaveOffboardingUserFleetTasks(
  prisma: PrismaClient,
  input: {
    cookie: string;
    userId: string;
    displayName?: string | null;
    email?: string | null;
  },
): Promise<{
  savedPath: string;
  payload: OffboardingFleetTasksFile;
  fleetExpertUrl: string;
}> {
  const apiConfig = loadOffboardingFleetApiConfig();
  const config = toFleetSupabaseConfig(apiConfig);

  const accessToken = resolveFleetAccessToken({
    cookie: input.cookie,
    supabaseRef: apiConfig.supabaseRef,
    cookieOnly: true,
  });

  const fleetTasks = await enrichFleetUserEvalTasksWithWriterNotes(
    { config, accessToken },
    await fetchAllEvalTasksForUser({ config, accessToken }, input.userId),
  );

  const ingestLookup = await loadPromptIngestLookup(prisma);
  const tasks = annotateFleetTasksWithIngestStatus(fleetTasks, ingestLookup);
  const { ingestedCount, missingCount } = summarizeFleetTaskIngest(tasks);

  const payload: OffboardingFleetTasksFile = {
    userId: input.userId,
    displayName: input.displayName ?? null,
    email: input.email ?? null,
    fetchedAtIso: new Date().toISOString(),
    teamId: apiConfig.teamId,
    taskCount: tasks.length,
    ingestedCount,
    missingCount,
    tasks,
  };

  const savedPath = saveOffboardingFleetTasksFile(payload);
  return {
    savedPath,
    payload,
    fleetExpertUrl: fleetExpertDashboardUrl(input.userId),
  };
}
