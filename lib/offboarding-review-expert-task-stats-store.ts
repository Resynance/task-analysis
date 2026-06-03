import "server-only";

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FleetExpertTaskStats } from "@/lib/fleet-expert-task-stats";

const STATS_RELATIVE_DEFAULT = "projects/offboarding-review/expert-task-stats.json";

export type OffboardingExpertTaskStatsRecord = FleetExpertTaskStats & {
  fetchedAtIso: string;
};

type ExpertTaskStatsFile = {
  updatedAtIso: string;
  byUserId: Record<string, OffboardingExpertTaskStatsRecord>;
};

function getStatsAbsolutePath(): string {
  const configured = (process.env.TASK_ANALYSIS_OFFBOARDING_EXPERT_TASK_STATS ?? "").trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...STATS_RELATIVE_DEFAULT.split("/"));
}

function readStatsFile(): ExpertTaskStatsFile {
  const file = getStatsAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), byUserId: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<ExpertTaskStatsFile>;
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      byUserId:
        parsed.byUserId && typeof parsed.byUserId === "object" ? parsed.byUserId : {},
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), byUserId: {} };
  }
}

async function writeStatsFile(content: ExpertTaskStatsFile): Promise<void> {
  const file = getStatsAbsolutePath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(content, null, 2)}\n`, "utf8");
}

export function loadOffboardingExpertTaskStatsByUserId(): Record<
  string,
  OffboardingExpertTaskStatsRecord
> {
  const file = readStatsFile();
  const out: Record<string, OffboardingExpertTaskStatsRecord> = {};
  for (const [userId, record] of Object.entries(file.byUserId)) {
    out[userId.toLowerCase()] = record;
  }
  return out;
}

export function loadOffboardingExpertTaskStatsForUser(
  userId: string,
): OffboardingExpertTaskStatsRecord | null {
  return loadOffboardingExpertTaskStatsByUserId()[userId.trim().toLowerCase()] ?? null;
}

export async function saveOffboardingExpertTaskStatsForUser(
  userId: string,
  stats: FleetExpertTaskStats,
  fetchedAtIso = new Date().toISOString(),
): Promise<OffboardingExpertTaskStatsRecord> {
  const key = userId.trim().toLowerCase();
  const record: OffboardingExpertTaskStatsRecord = {
    ...stats,
    fetchedAtIso,
  };
  const file = readStatsFile();
  file.byUserId[key] = record;
  file.updatedAtIso = fetchedAtIso;
  await writeStatsFile(file);
  return record;
}
