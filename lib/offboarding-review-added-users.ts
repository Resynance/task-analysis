import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  getOffboardingReviewAddedUsersAbsolutePath,
  type OffboardingReviewRoster,
} from "@/lib/offboarding-review-roster";

export type OffboardingReviewAddedUserEntry = {
  userId: string;
  email: string | null;
  displayName: string;
  addedAtIso: string;
  notes: string | null;
  relevantTaskIds?: string[];
};

type OffboardingReviewAddedUsersFile = {
  updatedAtIso: string;
  entries: OffboardingReviewAddedUserEntry[];
};

function readAddedUsersFile(roster: OffboardingReviewRoster): OffboardingReviewAddedUsersFile {
  const file = getOffboardingReviewAddedUsersAbsolutePath(roster);
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), entries: [] };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<OffboardingReviewAddedUsersFile>;
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      entries: entries.filter(
        (entry): entry is OffboardingReviewAddedUserEntry =>
          typeof entry === "object" &&
          entry !== null &&
          typeof (entry as OffboardingReviewAddedUserEntry).userId === "string" &&
          (entry as OffboardingReviewAddedUserEntry).userId.trim().length > 0,
      ),
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), entries: [] };
  }
}

export function loadOffboardingReviewAddedUsers(
  roster: OffboardingReviewRoster = "task_writers",
): OffboardingReviewAddedUserEntry[] {
  return readAddedUsersFile(roster).entries;
}

export async function writeOffboardingReviewAddedUsers(
  entries: OffboardingReviewAddedUserEntry[],
  roster: OffboardingReviewRoster = "task_writers",
): Promise<void> {
  const outPath = getOffboardingReviewAddedUsersAbsolutePath(roster);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(
    outPath,
    `${JSON.stringify({ updatedAtIso: new Date().toISOString(), entries }, null, 2)}\n`,
    "utf8",
  );
}

export async function updateOffboardingReviewAddedUserNotes(
  userId: string,
  notes: string | null,
  roster: OffboardingReviewRoster = "task_writers",
): Promise<boolean> {
  const file = readAddedUsersFile(roster);
  const index = file.entries.findIndex(
    (row) => row.userId.toLowerCase() === userId.trim().toLowerCase(),
  );
  if (index < 0) return false;

  file.entries[index] = {
    ...file.entries[index]!,
    notes,
  };
  file.updatedAtIso = new Date().toISOString();
  const outPath = getOffboardingReviewAddedUsersAbsolutePath(roster);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
  return true;
}

export async function appendOffboardingReviewAddedUser(
  entry: Omit<OffboardingReviewAddedUserEntry, "addedAtIso"> & { addedAtIso?: string },
  roster: OffboardingReviewRoster = "task_writers",
): Promise<OffboardingReviewAddedUserEntry> {
  const file = readAddedUsersFile(roster);
  const userId = entry.userId.trim();
  const normalizedEmail = entry.email?.trim().toLowerCase() ?? null;
  const incomingTaskIds = (entry.relevantTaskIds ?? [])
    .map((id) => id.trim())
    .filter((id) => id.length > 0);

  const nextEntry: OffboardingReviewAddedUserEntry = {
    userId,
    email: normalizedEmail,
    displayName: entry.displayName.trim(),
    notes: entry.notes?.trim() || null,
    addedAtIso: entry.addedAtIso ?? new Date().toISOString(),
    relevantTaskIds: incomingTaskIds,
  };

  const existingIndex = file.entries.findIndex(
    (row) =>
      row.userId.toLowerCase() === userId.toLowerCase() ||
      (normalizedEmail &&
        row.email?.toLowerCase() === normalizedEmail &&
        normalizedEmail.length > 0),
  );

  if (existingIndex >= 0) {
    const previous = file.entries[existingIndex]!;
    const mergedTaskIds = [
      ...new Set([
        ...(previous.relevantTaskIds ?? []),
        ...incomingTaskIds,
      ]),
    ];
    file.entries[existingIndex] = {
      ...previous,
      ...nextEntry,
      addedAtIso: previous.addedAtIso,
      relevantTaskIds: mergedTaskIds,
    };
  } else {
    file.entries.push(nextEntry);
  }

  file.updatedAtIso = new Date().toISOString();
  const outPath = getOffboardingReviewAddedUsersAbsolutePath(roster);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
  return existingIndex >= 0 ? file.entries[existingIndex]! : nextEntry;
}
