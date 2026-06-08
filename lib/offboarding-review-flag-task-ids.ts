import {
  loadOffboardingReviewAddedUsers,
  type OffboardingReviewAddedUserEntry,
  writeOffboardingReviewAddedUsers,
} from "@/lib/offboarding-review-added-users";
import type { OffboardingReviewRoster } from "@/lib/offboarding-review-roster";
import { loadSeniorReviewFlagsSnapshot } from "@/lib/senior-review-flags-store";
import {
  collectSeniorReviewFlagTaskIdsForPerson,
} from "@/lib/senior-review-flags-shared";
import type { SeniorReviewFlagsSnapshot } from "@/lib/senior-review-flags-types";

const FLAG_IMPORT_NOTES_RE = /senior review flags import/i;
const FLAGGED_TASKS_IN_NOTES_RE = /flagged tasks:\s*([^.]+)/i;

function uniqueTaskIds(ids: string[]): string[] {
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

function taskIdsFromImportNotes(notes: string | null): string[] {
  if (!notes?.trim()) return [];
  const match = notes.match(FLAGGED_TASKS_IN_NOTES_RE);
  if (!match?.[1]) return [];
  return uniqueTaskIds(match[1].split(/,\s*/));
}

function isFlagImportEntry(entry: OffboardingReviewAddedUserEntry): boolean {
  return FLAG_IMPORT_NOTES_RE.test(entry.notes ?? "");
}

function importRoleForRoster(roster: OffboardingReviewRoster): "task_author" | "qa_flagger" {
  return roster === "qa_feedback" ? "qa_flagger" : "task_author";
}

/** Resolve task ids for a manually added / flag-imported dashboard user. */
export function resolveRelevantTaskIdsForAddedUser(
  entry: OffboardingReviewAddedUserEntry,
  roster: OffboardingReviewRoster,
  snapshot: SeniorReviewFlagsSnapshot | null,
): string[] {
  const stored = uniqueTaskIds(entry.relevantTaskIds ?? []);
  if (stored.length > 0) return stored;

  const fromNotes = taskIdsFromImportNotes(entry.notes);
  if (fromNotes.length > 0) return fromNotes;

  if (!snapshot || !isFlagImportEntry(entry)) return [];

  return collectSeniorReviewFlagTaskIdsForPerson(
    snapshot,
    { id: entry.userId, email: entry.email },
    importRoleForRoster(roster),
  );
}

export function enrichOffboardingAddedUsersWithFlagTaskIds(
  entries: OffboardingReviewAddedUserEntry[],
  roster: OffboardingReviewRoster,
  snapshot: SeniorReviewFlagsSnapshot | null = loadSeniorReviewFlagsSnapshot(),
): OffboardingReviewAddedUserEntry[] {
  return entries.map((entry) => ({
    ...entry,
    relevantTaskIds: resolveRelevantTaskIdsForAddedUser(entry, roster, snapshot),
  }));
}

export type OffboardingFlagTaskIdsBackfillResult = {
  roster: OffboardingReviewRoster;
  snapshotAvailable: boolean;
  totalAddedUsers: number;
  updatedCount: number;
  users: Array<{
    userId: string;
    displayName: string;
    relevantTaskIds: string[];
  }>;
};

/** Persist task ids from flags snapshot / import notes onto added-users.json. */
export async function backfillOffboardingFlagImportTaskIds(
  roster: OffboardingReviewRoster = "task_writers",
): Promise<OffboardingFlagTaskIdsBackfillResult> {
  const snapshot = loadSeniorReviewFlagsSnapshot();
  const entries = loadOffboardingReviewAddedUsers(roster);
  const enriched = enrichOffboardingAddedUsersWithFlagTaskIds(entries, roster, snapshot);

  let updatedCount = 0;
  const users: OffboardingFlagTaskIdsBackfillResult["users"] = [];

  for (let i = 0; i < entries.length; i += 1) {
    const before = entries[i]!;
    const after = enriched[i]!;
    const beforeIds = uniqueTaskIds(before.relevantTaskIds ?? []);
    const afterIds = after.relevantTaskIds ?? [];
    if (afterIds.length > beforeIds.length) {
      updatedCount += 1;
      users.push({
        userId: after.userId,
        displayName: after.displayName,
        relevantTaskIds: afterIds,
      });
    }
  }

  if (updatedCount > 0) {
    await writeOffboardingReviewAddedUsers(enriched, roster);
  }

  return {
    roster,
    snapshotAvailable: Boolean(snapshot),
    totalAddedUsers: entries.length,
    updatedCount,
    users,
  };
}
