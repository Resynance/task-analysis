import type { PrismaClient } from "@/generated/prisma/client";
import { isValidAuthorDisplayName } from "@/lib/author-display";
import {
  getCreatedByEmailFromExtra,
  getCreatedByIdFromExtra,
  getCreatedByNameFromExtra,
} from "@/lib/explore/creator-from-extra";
import { fetchPromptLibraryMeta, type PromptLibraryMetaRow } from "@/lib/prompt-library-page";
import { getEnvironmentLabel } from "@/lib/task-environment";
import {
  getProjectFilterShortLabel,
  projectMatchesFilter,
  UNASSIGNED_PROJECT_QUERY,
  type ProjectFilter,
} from "@/lib/task-project";
import {
  getTaskLifecycleStatusFromExtra,
  isDiscardedTaskLifecycleStatus,
} from "@/lib/task-lifecycle";
import { supplementHighRevisionTasksFromFleet } from "@/lib/discarded-task-writers-high-revision-fleet";
import { resolveRevisionCountsForPromptMeta } from "@/lib/discarded-task-writers-revisions-server";
import { isHighRevisionCount } from "@/lib/discarded-task-writers-revisions";
import {
  DISCARDED_TASK_HIGH_REVISION_THRESHOLD,
  DISCARDED_TASK_WRITERS_DEFAULT_MIN_COUNT,
  DISCARDED_TASK_WRITERS_DEFAULT_WINDOW_DAYS,
  DISCARDED_TASK_WRITERS_FETCH_WINDOW_DAYS,
  type DiscardedTaskSample,
  type DiscardedTaskWriterRow,
  type DiscardedTaskWritersProjectAuthor,
  type DiscardedTaskWritersReport,
  type HighRevisionTaskWriterRow,
} from "@/lib/discarded-task-writers-types";
import { taskLifecycleFilterShortLabel } from "@/lib/task-lifecycle-filter";

export {
  DISCARDED_TASK_HIGH_REVISION_THRESHOLD,
  DISCARDED_TASK_WRITERS_DEFAULT_MIN_COUNT,
  DISCARDED_TASK_WRITERS_DEFAULT_WINDOW_DAYS,
  DISCARDED_TASK_WRITERS_FETCH_WINDOW_DAYS,
  type DiscardedTaskSample,
  type DiscardedTaskWriterRow,
  type DiscardedTaskWritersProjectAuthor,
  type DiscardedTaskWritersReport,
  type HighRevisionTaskWriterRow,
};

export { isDiscardedTaskLifecycleStatus };

/** Fleet `project_key` and CSV import slugs that refer to the same program. */
export const DISCARDED_WRITERS_LONG_HORIZON_PROJECT_KEYS = [
  "long-horizon",
  "finance_long_horizon",
  "finance-long-horizon",
  "proj_1775588126638_i71kuo0a9",
] as const;

/** Fleet `task_projects.id` values for alias groups above (when known). */
export const DISCARDED_WRITERS_FLEET_PROJECT_IDS: Partial<
  Record<(typeof DISCARDED_WRITERS_LONG_HORIZON_PROJECT_KEYS)[number], string[]>
> = {
  "long-horizon": ["d756bea1-7e00-4dc6-abfb-69c2cb19cb1c"],
};

const DISCARDED_WRITERS_PROJECT_ALIAS_GROUPS: readonly (readonly string[])[] = [
  DISCARDED_WRITERS_LONG_HORIZON_PROJECT_KEYS,
];

export function discardedWritersProjectAliasKeys(
  projectFilter: ProjectFilter,
): Set<string> | null {
  if (projectFilter === "all" || projectFilter === UNASSIGNED_PROJECT_QUERY) {
    return null;
  }
  const normalized = projectFilter.trim().toLowerCase();
  for (const group of DISCARDED_WRITERS_PROJECT_ALIAS_GROUPS) {
    const lowered = group.map((slug) => slug.toLowerCase());
    if (lowered.includes(normalized)) return new Set(lowered);
  }
  return new Set([normalized]);
}

export function discardedWritersProjectMatchesFilter(
  row: { projectKey?: string | null },
  projectFilter: ProjectFilter,
): boolean {
  const aliases = discardedWritersProjectAliasKeys(projectFilter);
  if (!aliases) return projectMatchesFilter(row, projectFilter);
  const key = (row.projectKey ?? "").trim().toLowerCase();
  return key.length > 0 && aliases.has(key);
}

function promptCreatedAt(row: PromptLibraryMetaRow): Date {
  return row.sourceCreated ?? row.createdAt;
}

function authorKeyFromExtra(extra: unknown): string {
  const id = getCreatedByIdFromExtra(extra);
  if (id) return id.toLowerCase();
  const email = getCreatedByEmailFromExtra(extra);
  if (email) return email;
  const name = getCreatedByNameFromExtra(extra);
  return name?.toLowerCase() ?? "";
}

function resolveAuthorDisplayName(
  extra: unknown,
  authorKey: string,
  nameByUserId: Map<string, string>,
): string {
  const id = getCreatedByIdFromExtra(extra);
  if (id) {
    const fromUsers = nameByUserId.get(id.toLowerCase());
    if (isValidAuthorDisplayName(fromUsers)) return fromUsers!.trim();
  }
  const name = getCreatedByNameFromExtra(extra);
  if (name) return name;
  const email = getCreatedByEmailFromExtra(extra);
  if (email) return email;
  if (authorKey) {
    const fromKey = nameByUserId.get(authorKey.toLowerCase());
    if (isValidAuthorDisplayName(fromKey)) return fromKey!.trim();
  }
  return authorKey || "Unknown author";
}

function toTaskSample(
  row: PromptLibraryMetaRow,
  revisionCount: number | null,
): DiscardedTaskSample {
  const lifecycleStatus = getTaskLifecycleStatusFromExtra(row.extra);
  const createdAt = promptCreatedAt(row);
  return {
    promptId: row.id,
    sourceKey: row.sourceKey,
    envKey: row.envKey,
    envLabel: getEnvironmentLabel(row.envKey),
    lifecycleLabel: lifecycleStatus
      ? taskLifecycleFilterShortLabel(lifecycleStatus)
      : "No status (legacy)",
    createdAtIso: createdAt.toISOString(),
    sourceCreatedIso: row.sourceCreated?.toISOString() ?? null,
    revisionCount,
    highRevision: isHighRevisionCount(revisionCount),
  };
}

const FLEET_USER_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listDiscardedTaskWritersProjectAuthors(
  prisma: PrismaClient,
  projectFilter: ProjectFilter,
  nameByUserId: Map<string, string> = new Map(),
): Promise<DiscardedTaskWritersProjectAuthor[]> {
  const promptMeta = await fetchPromptLibraryMeta(prisma);
  const byUserId = new Map<string, DiscardedTaskWritersProjectAuthor>();

  for (const row of promptMeta) {
    if (!discardedWritersProjectMatchesFilter(row, projectFilter)) continue;

    const fleetUserId = getCreatedByIdFromExtra(row.extra)?.trim().toLowerCase();
    if (!fleetUserId || !FLEET_USER_ID_RE.test(fleetUserId)) continue;

    if (byUserId.has(fleetUserId)) continue;

    const authorKey = fleetUserId;
    byUserId.set(fleetUserId, {
      userId: fleetUserId,
      displayName: resolveAuthorDisplayName(row.extra, authorKey, nameByUserId),
      email: getCreatedByEmailFromExtra(row.extra),
    });
  }

  return [...byUserId.values()].sort((a, b) =>
    a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }),
  );
}

export async function buildDiscardedTaskWritersReport(
  prisma: PrismaClient,
  options: {
    projectFilter: ProjectFilter;
    nameByUserId?: Map<string, string>;
    windowDays?: number;
    minDiscardedCount?: number;
    now?: Date;
    cookie?: string | null;
  },
): Promise<DiscardedTaskWritersReport> {
  const windowDays = options.windowDays ?? DISCARDED_TASK_WRITERS_DEFAULT_WINDOW_DAYS;
  const minDiscardedCount =
    options.minDiscardedCount ?? DISCARDED_TASK_WRITERS_DEFAULT_MIN_COUNT;
  const now = options.now ?? new Date();
  const windowEnd = now;
  const windowStart = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);

  const nameByUserId = options.nameByUserId ?? new Map<string, string>();
  const promptMeta = await fetchPromptLibraryMeta(prisma);
  const inWindowRows = promptMeta.filter((row) => {
    if (!discardedWritersProjectMatchesFilter(row, options.projectFilter)) return false;
    const createdAt = promptCreatedAt(row);
    return createdAt >= windowStart && createdAt <= windowEnd;
  });
  const revisionCounts = await resolveRevisionCountsForPromptMeta(inWindowRows, {
    cookie: options.cookie,
  });

  const byAuthor = new Map<
    string,
    {
      displayName: string;
      email: string | null;
      discardedTasks: DiscardedTaskSample[];
      highRevisionTasks: DiscardedTaskSample[];
    }
  >();

  let totalDiscardedTasksInWindow = 0;
  let totalHighRevisionTasksInWindow = 0;

  for (const row of inWindowRows) {
    const revisionCount = revisionCounts.get(row.id) ?? null;
    const authorKey = authorKeyFromExtra(row.extra);
    if (!authorKey) continue;

    const isDiscarded = isDiscardedTaskLifecycleStatus(
      getTaskLifecycleStatusFromExtra(row.extra),
    );
    const bucket = byAuthor.get(authorKey) ?? {
      displayName: resolveAuthorDisplayName(row.extra, authorKey, nameByUserId),
      email: getCreatedByEmailFromExtra(row.extra),
      discardedTasks: [],
      highRevisionTasks: [],
    };

    if (isDiscarded) {
      totalDiscardedTasksInWindow += 1;
      bucket.discardedTasks.push(toTaskSample(row, revisionCount));
    }

    // High-revision category: any lifecycle status in the window.
    if (isHighRevisionCount(revisionCount)) {
      totalHighRevisionTasksInWindow += 1;
      bucket.highRevisionTasks.push(toTaskSample(row, revisionCount));
    }

    byAuthor.set(authorKey, bucket);
  }

  const cookie = options.cookie?.trim();
  if (cookie) {
    await supplementHighRevisionTasksFromFleet(byAuthor, { totalHighRevisionTasksInWindow }, {
      cookie,
      projectFilter: options.projectFilter,
      windowStart,
      windowEnd,
      nameByUserId,
    });
  }

  const sortTasks = (tasks: DiscardedTaskSample[]) =>
    [...tasks].sort((a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso));

  const discardedWriters: DiscardedTaskWriterRow[] = [...byAuthor.entries()]
    .map(([authorKey, bucket]) => ({
      authorKey,
      displayName: bucket.displayName,
      email: bucket.email,
      discardedCount: bucket.discardedTasks.length,
      tasks: sortTasks(bucket.discardedTasks),
    }))
    .filter((writer) => writer.discardedCount >= minDiscardedCount)
    .sort(
      (a, b) =>
        b.discardedCount - a.discardedCount ||
        a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }),
    );

  const highRevisionWriters: HighRevisionTaskWriterRow[] = [...byAuthor.entries()]
    .map(([authorKey, bucket]) => ({
      authorKey,
      displayName: bucket.displayName,
      email: bucket.email,
      highRevisionCount: bucket.highRevisionTasks.length,
      tasks: sortTasks(bucket.highRevisionTasks),
    }))
    .filter((writer) => writer.highRevisionCount > 0)
    .sort(
      (a, b) =>
        b.highRevisionCount - a.highRevisionCount ||
        a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }),
    );

  return {
    projectFilter: options.projectFilter,
    projectLabel: getProjectFilterShortLabel(options.projectFilter),
    windowDays,
    windowStartIso: windowStart.toISOString(),
    windowEndIso: windowEnd.toISOString(),
    minDiscardedCount,
    generatedAtIso: now.toISOString(),
    totalDiscardedTasksInWindow,
    totalHighRevisionTasksInWindow,
    discardedWritersMatchingThreshold: discardedWriters.length,
    highRevisionWritersCount: highRevisionWriters.length,
    discardedWriters,
    highRevisionWriters,
  };
}
