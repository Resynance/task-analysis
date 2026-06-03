/** Client-safe templating analysis helpers (no Node/fs/Prisma imports). */

import type { UserTaskAuthenticityTaskResult } from "@/lib/user-task-authenticity-types";

/** Minimum tasks sharing the same opening template to flag suspicion. */
export const OFFBOARDING_TEMPLATING_SUSPECTED_GROUP_MIN = 2;

/** Minimum nearest-neighbor shingle overlap (0–100) to flag self-templating. */
export const OFFBOARDING_TEMPLATING_SUSPECTED_OVERLAP_MIN = 35;

/** Minimum combined template/similarity signal score to flag. */
export const OFFBOARDING_TEMPLATING_SUSPECTED_SCORE_MIN = 45;

function tokenize(text: string): string[] {
  return (
    text
      .toLowerCase()
      .match(/[a-z0-9]+(?:'[a-z0-9]+)?/g)
      ?.filter((token) => token.length > 1) ?? []
  );
}

function openingTemplateKey(text: string): string {
  return tokenize(text)
    .slice(0, 18)
    .map((token) => (/^\d+$/.test(token) ? "<n>" : token))
    .join(" ");
}

export function groupTasksByOpeningTemplate(
  tasks: UserTaskAuthenticityTaskResult[],
): Array<{ key: string; preview: string; taskIds: string[]; count: number }> {
  const groups = new Map<string, { preview: string; taskIds: string[] }>();
  for (const task of tasks) {
    const key = openingTemplateKey(task.text);
    if (!key) continue;
    const existing = groups.get(key);
    if (existing) {
      existing.taskIds.push(task.id);
      continue;
    }
    groups.set(key, {
      preview: task.textPreview || task.text.slice(0, 120),
      taskIds: [task.id],
    });
  }
  return [...groups.entries()]
    .map(([key, group]) => ({
      key,
      preview: group.preview,
      taskIds: group.taskIds,
      count: group.taskIds.length,
    }))
    .filter((group) => group.count >= OFFBOARDING_TEMPLATING_SUSPECTED_GROUP_MIN)
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

export function templatingSignalScore(task: UserTaskAuthenticityTaskResult): number {
  const templated = task.signals.find((signal) => signal.kind === "templated")?.score ?? 0;
  const similar = task.signals.find((signal) => signal.kind === "similar")?.score ?? 0;
  return Math.max(templated, similar);
}

export function isSuspectedTemplatedTask(task: UserTaskAuthenticityTaskResult): boolean {
  if (task.templateGroupSize >= OFFBOARDING_TEMPLATING_SUSPECTED_GROUP_MIN) return true;
  if ((task.nearestNeighbor?.score ?? 0) >= OFFBOARDING_TEMPLATING_SUSPECTED_OVERLAP_MIN) {
    return true;
  }
  return templatingSignalScore(task) >= OFFBOARDING_TEMPLATING_SUSPECTED_SCORE_MIN;
}

export function templateGroupStatsFromTaskTexts(
  tasks: Array<{ text: string }>,
): { templateGroupCount: number; maxTemplateGroupSize: number } {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    const key = openingTemplateKey(task.text);
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const multiMemberGroups = [...counts.values()].filter(
    (size) => size >= OFFBOARDING_TEMPLATING_SUSPECTED_GROUP_MIN,
  );
  return {
    templateGroupCount: multiMemberGroups.length,
    maxTemplateGroupSize:
      multiMemberGroups.length > 0 ? Math.max(...multiMemberGroups) : 1,
  };
}
