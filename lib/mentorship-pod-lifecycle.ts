import type { PromptLibraryMetaRow } from "@/lib/prompt-library-page";
import { getTaskLifecycleStatusFromExtra } from "@/lib/task-lifecycle";
import {
  TASK_LIFECYCLE_UNSET_QUERY,
  taskLifecycleFilterShortLabel,
} from "@/lib/task-lifecycle-filter";
import type { MenteeActivityMatcher } from "@/lib/mentorship-metrics";

function rowActivityAt(
  sourceCreated: Date | null | undefined,
  createdAt: Date,
): Date {
  return sourceCreated ?? createdAt;
}

function isOnOrAfterSince(
  sourceCreated: Date | null | undefined,
  createdAt: Date,
  since: Date | undefined,
): boolean {
  if (!since) return true;
  return rowActivityAt(sourceCreated, createdAt) >= since;
}

export type PodLifecycleCount = {
  /** Lowercase slug or `_unset` for legacy imports. */
  key: string;
  label: string;
  count: number;
};

export function lifecycleKeyFromExtra(extra: unknown): string {
  const status = getTaskLifecycleStatusFromExtra(extra);
  return status?.toLowerCase() ?? TASK_LIFECYCLE_UNSET_QUERY;
}

function lifecycleLabelFromKey(key: string): string {
  if (key === TASK_LIFECYCLE_UNSET_QUERY) {
    return taskLifecycleFilterShortLabel(TASK_LIFECYCLE_UNSET_QUERY);
  }
  return taskLifecycleFilterShortLabel(key);
}

const LIFECYCLE_SORT_ORDER: Record<string, number> = {
  production: 0,
  staging: 1,
  development: 2,
  [TASK_LIFECYCLE_UNSET_QUERY]: 99,
};

export function lifecycleCountsFromMap(map: Map<string, number>): PodLifecycleCount[] {
  const counts: PodLifecycleCount[] = [...map.entries()].map(([key, count]) => ({
    key,
    label: lifecycleLabelFromKey(key),
    count,
  }));
  return sortPodLifecycleCounts(counts);
}

export function incrementPromptLifecycle(
  map: Map<string, number>,
  extra: unknown,
): void {
  const key = lifecycleKeyFromExtra(extra);
  map.set(key, (map.get(key) ?? 0) + 1);
}

export function sortPodLifecycleCounts(
  counts: PodLifecycleCount[],
): PodLifecycleCount[] {
  return [...counts].sort((a, b) => {
    const oa = LIFECYCLE_SORT_ORDER[a.key] ?? 50;
    const ob = LIFECYCLE_SORT_ORDER[b.key] ?? 50;
    if (oa !== ob) return oa - ob;
    if (b.count !== a.count) return b.count - a.count;
    return a.label.localeCompare(b.label);
  });
}

export function computePodLifecycleCounts(
  promptMeta: PromptLibraryMetaRow[],
  matchers: MenteeActivityMatcher[],
  options?: {
    since?: Date;
  },
): PodLifecycleCount[] {
  const since = options?.since;
  const map = new Map<string, number>();
  const countedPromptIds = new Set<string>();

  for (const m of promptMeta) {
    if (!isOnOrAfterSince(m.sourceCreated, m.createdAt, since)) continue;
    if (!matchers.some((matcher) => matcher.matchesPrompt(m))) continue;
    if (countedPromptIds.has(m.id)) continue;
    countedPromptIds.add(m.id);

    incrementPromptLifecycle(map, m.extra);
  }

  return lifecycleCountsFromMap(map);
}

/** Print/PDF badge tone from lifecycle slug. */
export function lifecycleBadgeTone(key: string): string {
  if (key === "production") return "production";
  if (key === "staging") return "staging";
  if (key === TASK_LIFECYCLE_UNSET_QUERY) return "unset";
  return "other";
}
