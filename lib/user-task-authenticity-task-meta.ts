import type { PrismaClient } from "@/generated/prisma/client";
import { getEffectiveEnvKey } from "@/lib/prompt-scope-fields";
import { getTaskLifecycleStatusFromExtra } from "@/lib/task-lifecycle";
import {
  createdAtIsoFromPromptRow,
  projectLabelFromPromptScope,
} from "@/lib/user-task-authenticity-analysis";
import type { UserTaskAuthenticityTaskResult } from "@/lib/user-task-authenticity-types";

export type PromptRowForAuthenticityMeta = {
  id: string;
  sourceId: string | null;
  sourceKey: string | null;
  projectKey: string;
  envKey: string | null;
  extra: unknown;
  sourceCreated: Date | null;
  createdAt: Date;
};

const PROMPT_SELECT_FOR_AUTHENTICITY_META = {
  id: true,
  sourceId: true,
  sourceKey: true,
  projectKey: true,
  envKey: true,
  extra: true,
  sourceCreated: true,
  createdAt: true,
} as const;

export function authenticityMetaFromPromptRow(
  row: PromptRowForAuthenticityMeta,
): {
  project: string | null;
  environment: string | null;
  createdAtIso: string | null;
  lifecycleStatus: string | null;
} {
  return {
    project: projectLabelFromPromptScope(row),
    environment: getEffectiveEnvKey(row),
    createdAtIso: createdAtIsoFromPromptRow(row),
    lifecycleStatus: getTaskLifecycleStatusFromExtra(row.extra),
  };
}

export function buildPromptRowIndexForAuthenticityTasks(
  rows: PromptRowForAuthenticityMeta[],
): Map<string, PromptRowForAuthenticityMeta> {
  const index = new Map<string, PromptRowForAuthenticityMeta>();
  for (const row of rows) {
    const sourceKey = row.sourceKey?.trim();
    const sourceId = row.sourceId?.trim();
    if (sourceKey) index.set(sourceKey, row);
    if (sourceId) index.set(sourceId, row);
    index.set(row.id, row);
  }
  return index;
}

export function enrichAuthenticityTaskResultsFromPromptRows(
  tasks: UserTaskAuthenticityTaskResult[],
  rows: PromptRowForAuthenticityMeta[],
): UserTaskAuthenticityTaskResult[] {
  if (tasks.length === 0 || rows.length === 0) return tasks;
  const index = buildPromptRowIndexForAuthenticityTasks(rows);
  return tasks.map((task) => {
    const row = index.get(task.id.trim());
    if (!row) return task;
    const meta = authenticityMetaFromPromptRow(row);
    return {
      ...task,
      project: meta.project ?? task.project,
      environment: meta.environment ?? task.environment,
      createdAtIso: meta.createdAtIso ?? task.createdAtIso,
      lifecycleStatus: task.lifecycleStatus ?? meta.lifecycleStatus,
    };
  });
}

export async function enrichAuthenticityTaskResultsFromPromptLibrary(
  prisma: PrismaClient,
  tasks: UserTaskAuthenticityTaskResult[],
): Promise<UserTaskAuthenticityTaskResult[]> {
  const taskIds = [...new Set(tasks.map((task) => task.id.trim()).filter(Boolean))];
  if (taskIds.length === 0) return tasks;

  const rows = await prisma.prompt.findMany({
    where: {
      OR: [
        { sourceKey: { in: taskIds } },
        { sourceId: { in: taskIds } },
        { id: { in: taskIds } },
      ],
    },
    select: PROMPT_SELECT_FOR_AUTHENTICITY_META,
  });

  return enrichAuthenticityTaskResultsFromPromptRows(tasks, rows);
}
