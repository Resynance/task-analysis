import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { OffboardingInvestigateRun } from "@/lib/offboarding-review-investigate-run-types";

const RUNS_DIR_RELATIVE = "projects/offboarding-review/investigate-runs/runs";
const ACTIVE_INDEX_RELATIVE = "projects/offboarding-review/investigate-runs/active-by-user.json";

type ActiveIndex = Record<string, string>;

function runsDirAbsolute(): string {
  return path.join(process.cwd(), ...RUNS_DIR_RELATIVE.split("/"));
}

function activeIndexAbsolute(): string {
  return path.join(process.cwd(), ...ACTIVE_INDEX_RELATIVE.split("/"));
}

async function ensureRunsDir(): Promise<void> {
  await mkdir(runsDirAbsolute(), { recursive: true });
}

function runFilePath(runId: string): string {
  return path.join(runsDirAbsolute(), `${runId}.json`);
}

async function readActiveIndex(): Promise<ActiveIndex> {
  const file = activeIndexAbsolute();
  if (!existsSync(file)) return {};
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const index: ActiveIndex = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") index[key] = value;
    }
    return index;
  } catch {
    return {};
  }
}

async function writeActiveIndex(index: ActiveIndex): Promise<void> {
  await mkdir(path.dirname(activeIndexAbsolute()), { recursive: true });
  const tmp = `${activeIndexAbsolute()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(index, null, 2)}\n`, "utf8");
  await rename(tmp, activeIndexAbsolute());
}

async function writeRunFile(run: OffboardingInvestigateRun): Promise<void> {
  await ensureRunsDir();
  const target = runFilePath(run.runId);
  const tmp = `${target}.tmp`;
  await writeFile(tmp, `${JSON.stringify(run, null, 2)}\n`, "utf8");
  await rename(tmp, target);
}

export function newInvestigateRunId(): string {
  return randomUUID();
}

export async function saveOffboardingInvestigateRun(
  run: OffboardingInvestigateRun,
): Promise<void> {
  await writeRunFile(run);
  const index = await readActiveIndex();
  if (run.status === "running") {
    index[run.userKey] = run.runId;
  } else {
    delete index[run.userKey];
  }
  await writeActiveIndex(index);
}

export async function loadOffboardingInvestigateRun(
  runId: string,
): Promise<OffboardingInvestigateRun | null> {
  const file = runFilePath(runId);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(await readFile(file, "utf8")) as OffboardingInvestigateRun;
  } catch {
    return null;
  }
}

export async function loadActiveOffboardingInvestigateRunForUser(
  userKey: string,
): Promise<OffboardingInvestigateRun | null> {
  const index = await readActiveIndex();
  const runId = index[userKey];
  if (!runId) return null;
  const run = await loadOffboardingInvestigateRun(runId);
  if (!run || run.status !== "running") {
    if (runId) {
      delete index[userKey];
      await writeActiveIndex(index);
    }
    return null;
  }
  return run;
}

export async function listActiveOffboardingInvestigateRunIds(): Promise<string[]> {
  const index = await readActiveIndex();
  return [...new Set(Object.values(index))];
}
