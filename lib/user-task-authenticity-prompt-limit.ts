import { getCreatedByIdFromExtra } from "@/lib/explore/creator-from-extra";
import { USER_TASK_AUTHENTICITY_UNKNOWN_AUTHOR_ID } from "@/lib/user-task-authenticity-types";

export type AuthenticityPromptRowForLimit = {
  id: string;
  extra: unknown;
  sourceCreated: Date | null;
  createdAt: Date;
};

function promptRowRecencyMs(row: AuthenticityPromptRowForLimit): number {
  if (row.sourceCreated) return row.sourceCreated.getTime();
  if (row.extra && typeof row.extra === "object" && !Array.isArray(row.extra)) {
    const createdAt = (row.extra as Record<string, unknown>).created_at;
    if (typeof createdAt === "string") {
      const parsed = Date.parse(createdAt);
      if (!Number.isNaN(parsed)) return parsed;
    }
  }
  return row.createdAt.getTime();
}

function sortPromptRowsByRecency<T extends AuthenticityPromptRowForLimit>(
  rows: T[],
): T[] {
  return [...rows].sort((a, b) => promptRowRecencyMs(b) - promptRowRecencyMs(a));
}

/** Keep the N most recent prompt rows (per author when `perAuthor` is true). */
export function limitAuthenticityPromptRowsToMostRecent<
  T extends AuthenticityPromptRowForLimit,
>(rows: T[], max: number, perAuthor: boolean): T[] {
  if (max <= 0) return sortPromptRowsByRecency(rows);
  if (!perAuthor) {
    return sortPromptRowsByRecency(rows).slice(0, max);
  }

  const byAuthor = new Map<string, T[]>();
  for (const row of rows) {
    const authorKey =
      getCreatedByIdFromExtra(row.extra)?.trim().toLowerCase() ??
      USER_TASK_AUTHENTICITY_UNKNOWN_AUTHOR_ID;
    const bucket = byAuthor.get(authorKey) ?? [];
    bucket.push(row);
    byAuthor.set(authorKey, bucket);
  }

  const limited: T[] = [];
  for (const bucket of byAuthor.values()) {
    limited.push(...sortPromptRowsByRecency(bucket).slice(0, max));
  }
  return sortPromptRowsByRecency(limited);
}
