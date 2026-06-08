import type { PrismaClient } from "@/generated/prisma/client";
import type { FleetUserEvalTaskWithIngest } from "@/lib/offboarding-fleet-task-ingest";
import type { OffboardingAuthenticityTask } from "@/lib/offboarding-review-authenticity-types";
import { loadOffboardingFleetTasksFile } from "@/lib/offboarding-review-fleet-tasks";
import { promptRowsToAuthenticityInputTasks } from "@/lib/user-task-authenticity-analysis";
import type { UserTaskAuthenticityInputTask } from "@/lib/user-task-authenticity-types";

export function uniqueRelevantTaskIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Normalized keys used to match Fleet task id/key and prompt sourceId/sourceKey. */
export function taskRefMatchKeys(ref: string): string[] {
  const trimmed = ref.trim();
  if (!trimmed) return [];
  const lower = trimmed.toLowerCase();
  const keys = new Set<string>([lower]);
  if (lower.startsWith("task_")) {
    keys.add(lower.slice(5));
    keys.add(`task-${lower.slice(5)}`);
  }
  if (lower.startsWith("task-")) {
    keys.add(lower.replace(/^task-/, "task_"));
  }
  return [...keys];
}

export function fleetTaskMatchesRef(
  task: FleetUserEvalTaskWithIngest,
  ref: string,
): boolean {
  const keys = taskRefMatchKeys(ref);
  const id = task.id.trim().toLowerCase();
  const key = task.key?.trim().toLowerCase();
  return keys.some((needle) => needle === id || (key != null && needle === key));
}

export function promptRowMatchesRef(
  row: { sourceId: string | null; sourceKey: string | null },
  ref: string,
): boolean {
  const keys = taskRefMatchKeys(ref);
  const sourceId = row.sourceId?.trim().toLowerCase();
  const sourceKey = row.sourceKey?.trim().toLowerCase();
  return keys.some(
    (needle) =>
      (sourceId != null && needle === sourceId) ||
      (sourceKey != null && needle === sourceKey),
  );
}

function authenticityInputTaskKey(task: UserTaskAuthenticityInputTask): string {
  return task.id.trim().toLowerCase();
}

/** Flag-identified tasks are always kept; standard tasks fill remaining slots up to maxTasks. */
export function mergeAuthenticityInputTasksWithFlagged(
  flagged: UserTaskAuthenticityInputTask[],
  standard: UserTaskAuthenticityInputTask[],
  maxTasks?: number,
): UserTaskAuthenticityInputTask[] {
  const seen = new Set<string>();
  const out: UserTaskAuthenticityInputTask[] = [];
  let sourceIndex = 0;

  for (const task of flagged) {
    const key = authenticityInputTaskKey(task);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...task, sourceIndex: sourceIndex++ });
  }

  let standardSlots =
    maxTasks === undefined ? Number.POSITIVE_INFINITY : Math.max(0, maxTasks - out.length);
  for (const task of standard) {
    if (standardSlots <= 0) break;
    const key = authenticityInputTaskKey(task);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...task, sourceIndex: sourceIndex++ });
    standardSlots -= 1;
  }

  return out;
}

export function mergeOffboardingAuthenticityTasksWithFlagged(
  flagged: OffboardingAuthenticityTask[],
  standard: OffboardingAuthenticityTask[],
  maxTasks?: number,
): OffboardingAuthenticityTask[] {
  const seen = new Set<string>();
  const out: OffboardingAuthenticityTask[] = [];

  for (const task of flagged) {
    const key = task.id.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(task);
  }

  let standardSlots =
    maxTasks === undefined ? Number.POSITIVE_INFINITY : Math.max(0, maxTasks - out.length);
  for (const task of standard) {
    if (standardSlots <= 0) break;
    const key = task.id.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(task);
  }

  return out;
}

const promptSelectForFlagged = {
  id: true,
  body: true,
  sourceId: true,
  sourceKey: true,
  projectKey: true,
  envKey: true,
  extra: true,
  sourceCreated: true,
  createdAt: true,
} as const;

/** Load prompt-backed tasks for senior-review flag task ids (always included in reports). */
export async function loadFlaggedAuthenticityInputTasks(
  prisma: PrismaClient,
  input: {
    userId: string;
    relevantTaskIds: string[];
    fleetTasks?: FleetUserEvalTaskWithIngest[] | null;
  },
): Promise<{
  tasks: UserTaskAuthenticityInputTask[];
  unresolvedRefs: string[];
  skippedNoPrompt: number;
}> {
  const refs = uniqueRelevantTaskIds(input.relevantTaskIds);
  if (refs.length === 0) {
    return { tasks: [], unresolvedRefs: [], skippedNoPrompt: 0 };
  }

  const userId = input.userId.trim();
  const fleetTasks =
    input.fleetTasks ?? loadOffboardingFleetTasksFile(userId)?.tasks ?? [];

  const prompts = await prisma.prompt.findMany({
    where: {
      extra: { path: "created_by", equals: userId },
    },
    select: promptSelectForFlagged,
  });

  const tasksByKey = new Map<string, UserTaskAuthenticityInputTask>();
  const unresolvedRefs: string[] = [];
  let skippedNoPrompt = 0;
  let sourceIndex = 0;

  for (const ref of refs) {
    const prompt = prompts.find((row) => promptRowMatchesRef(row, ref));
    if (prompt?.body?.trim()) {
      const { tasks } = promptRowsToAuthenticityInputTasks([prompt]);
      for (const task of tasks) {
        const key = authenticityInputTaskKey(task);
        if (tasksByKey.has(key)) continue;
        tasksByKey.set(key, { ...task, sourceIndex: sourceIndex++ });
      }
      continue;
    }

    const fleetTask = fleetTasks.find((task) => fleetTaskMatchesRef(task, ref));
    if (!fleetTask) {
      unresolvedRefs.push(ref);
      continue;
    }

    skippedNoPrompt += 1;
  }

  return {
    tasks: [...tasksByKey.values()],
    unresolvedRefs,
    skippedNoPrompt,
  };
}
