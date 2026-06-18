import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  getOffboardingReviewRemovedUsersAbsolutePath,
  type OffboardingReviewRoster,
} from "@/lib/offboarding-review-roster";

export type OffboardingReviewRemovedUserEntry = {
  userId: string | null;
  email: string | null;
  removedAtIso: string;
};

type OffboardingReviewRemovedUsersFile = {
  updatedAtIso: string;
  entries: OffboardingReviewRemovedUserEntry[];
};

function normalizeRemovedEntry(value: unknown): OffboardingReviewRemovedUserEntry | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const userId =
    typeof row.userId === "string" && row.userId.trim() ? row.userId.trim().toLowerCase() : null;
  const email =
    typeof row.email === "string" && row.email.trim()
      ? row.email.trim().toLowerCase()
      : null;
  if (!userId && !email) return null;
  const removedAtIso =
    typeof row.removedAtIso === "string" && row.removedAtIso.trim()
      ? row.removedAtIso.trim()
      : new Date(0).toISOString();
  return { userId, email, removedAtIso };
}

function readRemovedUsersFile(
  roster: OffboardingReviewRoster,
): OffboardingReviewRemovedUsersFile {
  const file = getOffboardingReviewRemovedUsersAbsolutePath(roster);
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), entries: [] };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<
      OffboardingReviewRemovedUsersFile
    >;
    const entries = Array.isArray(parsed.entries)
      ? parsed.entries
          .map((entry) => normalizeRemovedEntry(entry))
          .filter((entry): entry is OffboardingReviewRemovedUserEntry => entry != null)
      : [];
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      entries,
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), entries: [] };
  }
}

export function loadOffboardingReviewRemovedUsers(
  roster: OffboardingReviewRoster = "task_writers",
): OffboardingReviewRemovedUserEntry[] {
  return readRemovedUsersFile(roster).entries;
}

export function isOffboardingReviewUserRemoved(
  user: { userId: string | null; csvEmail: string | null },
  removedEntries: OffboardingReviewRemovedUserEntry[],
): boolean {
  const userId = user.userId?.trim().toLowerCase();
  const email = user.csvEmail?.trim().toLowerCase();
  if (!userId && !email) return false;

  return removedEntries.some((entry) => {
    if (userId && entry.userId === userId) return true;
    if (email && entry.email === email) return true;
    return false;
  });
}

export async function removeOffboardingReviewRemovedUser(
  input: { userId?: string | null; email?: string | null },
  roster: OffboardingReviewRoster = "task_writers",
): Promise<boolean> {
  const userId = input.userId?.trim().toLowerCase();
  const email = input.email?.trim().toLowerCase();
  if (!userId && !email) return false;

  const file = readRemovedUsersFile(roster);
  const nextEntries = file.entries.filter((entry) => {
    if (userId && entry.userId === userId) return false;
    if (email && entry.email === email) return false;
    return true;
  });
  if (nextEntries.length === file.entries.length) return false;

  file.entries = nextEntries;
  file.updatedAtIso = new Date().toISOString();

  const outPath = getOffboardingReviewRemovedUsersAbsolutePath(roster);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
  return true;
}

export async function appendOffboardingReviewRemovedUser(
  input: {
    userId: string | null;
    email: string | null;
  },
  roster: OffboardingReviewRoster = "task_writers",
): Promise<OffboardingReviewRemovedUserEntry> {
  const userId = input.userId?.trim().toLowerCase() ?? null;
  const email = input.email?.trim().toLowerCase() ?? null;
  if (!userId && !email) {
    throw new Error("userId or email is required to remove a user from the dashboard.");
  }

  const file = readRemovedUsersFile(roster);
  const alreadyRemoved = file.entries.some((entry) => {
    if (userId && entry.userId === userId) return true;
    if (email && entry.email === email) return true;
    return false;
  });

  const entry: OffboardingReviewRemovedUserEntry = {
    userId,
    email,
    removedAtIso: new Date().toISOString(),
  };

  if (!alreadyRemoved) {
    file.entries.push(entry);
  }
  file.updatedAtIso = new Date().toISOString();

  const outPath = getOffboardingReviewRemovedUsersAbsolutePath(roster);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
  return entry;
}
