import type { PrismaClient } from "@/generated/prisma/client";
import { getTaskLifecycleStatusFromExtra } from "@/lib/task-lifecycle";
import {
  TASK_LIFECYCLE_UNSET_QUERY,
  taskLifecycleFilterShortLabel,
} from "@/lib/task-lifecycle-filter";
import { getEnvironmentLabel } from "@/lib/task-environment";
import {
  getProjectFilterShortLabel,
  projectMatchesFilter,
  type ProjectFilter,
} from "@/lib/task-project";

export const FINANCE_LONG_HORIZON_PROJECT = "finance_long_horizon";

const LIFECYCLE_SORT_ORDER: Record<string, number> = {
  production: 0,
  staging: 1,
  development: 2,
  "escalated-fleet-review": 3,
  "platform_processing": 4,
  "recovery-verifier": 5,
  "recovery-diff": 6,
  bugged: 7,
  disputed: 8,
  dismissed: 9,
  discarded: 10,
  [TASK_LIFECYCLE_UNSET_QUERY]: 99,
};

export type LifecycleStatusColumn = {
  key: string;
  label: string;
};

export type EnvironmentLifecycleRow = {
  envKey: string;
  envLabel: string;
  totalTasks: number;
  countsByLifecycle: Record<string, number>;
};

export type ProjectLifecycleByEnvReport = {
  projectFilter: ProjectFilter;
  projectLabel: string;
  generatedAtIso: string;
  totalTasks: number;
  lifecycleColumns: LifecycleStatusColumn[];
  environments: EnvironmentLifecycleRow[];
};

function lifecycleKeyFromExtra(extra: unknown): string {
  const status = getTaskLifecycleStatusFromExtra(extra);
  return status?.toLowerCase() ?? TASK_LIFECYCLE_UNSET_QUERY;
}

function lifecycleLabelFromKey(key: string): string {
  return taskLifecycleFilterShortLabel(
    key === TASK_LIFECYCLE_UNSET_QUERY ? TASK_LIFECYCLE_UNSET_QUERY : key,
  );
}

function sortLifecycleKeys(keys: Iterable<string>): string[] {
  return [...keys].sort((a, b) => {
    const ao = LIFECYCLE_SORT_ORDER[a] ?? 50;
    const bo = LIFECYCLE_SORT_ORDER[b] ?? 50;
    if (ao !== bo) return ao - bo;
    return lifecycleLabelFromKey(a).localeCompare(lifecycleLabelFromKey(b));
  });
}

export async function buildProjectLifecycleByEnvReport(
  prisma: PrismaClient,
  projectFilter: ProjectFilter,
): Promise<ProjectLifecycleByEnvReport> {
  const rows = await prisma.prompt.findMany({
    select: { envKey: true, extra: true, projectKey: true },
  });

  const envMaps = new Map<string, Map<string, number>>();
  const allLifecycleKeys = new Set<string>();
  let totalTasks = 0;

  for (const row of rows) {
    if (!projectMatchesFilter(row, projectFilter)) continue;

    totalTasks += 1;
    const envKey = row.envKey?.trim() || "";
    const lifecycleKey = lifecycleKeyFromExtra(row.extra);
    allLifecycleKeys.add(lifecycleKey);

    const byLifecycle = envMaps.get(envKey) ?? new Map<string, number>();
    byLifecycle.set(lifecycleKey, (byLifecycle.get(lifecycleKey) ?? 0) + 1);
    envMaps.set(envKey, byLifecycle);
  }

  const lifecycleColumns: LifecycleStatusColumn[] = sortLifecycleKeys(
    allLifecycleKeys,
  ).map((key) => ({
    key,
    label: lifecycleLabelFromKey(key),
  }));

  const environments: EnvironmentLifecycleRow[] = [...envMaps.entries()]
    .sort(([a], [b]) => {
      const labelA = getEnvironmentLabel(a || null);
      const labelB = getEnvironmentLabel(b || null);
      return labelA.localeCompare(labelB) || a.localeCompare(b);
    })
    .map(([envKey, counts]) => {
      const countsByLifecycle: Record<string, number> = {};
      let rowTotal = 0;
      for (const [key, count] of counts) {
        countsByLifecycle[key] = count;
        rowTotal += count;
      }
      return {
        envKey: envKey || "(no env)",
        envLabel: envKey ? getEnvironmentLabel(envKey) : "No env key",
        totalTasks: rowTotal,
        countsByLifecycle,
      };
    });

  return {
    projectFilter,
    projectLabel: getProjectFilterShortLabel(projectFilter),
    generatedAtIso: new Date().toISOString(),
    totalTasks,
    lifecycleColumns,
    environments,
  };
}
