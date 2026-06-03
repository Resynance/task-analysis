import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type OffboardingReviewAddedUserEntry = {
  userId: string;
  email: string | null;
  displayName: string;
  addedAtIso: string;
  notes: string | null;
};

type OffboardingReviewAddedUsersFile = {
  updatedAtIso: string;
  entries: OffboardingReviewAddedUserEntry[];
};

const ADDED_USERS_RELATIVE_DEFAULT = "projects/offboarding-review/added-users.json";

function getAddedUsersAbsolutePath(): string {
  const configured = (process.env.TASK_ANALYSIS_OFFBOARDING_REVIEW_ADDED_USERS ?? "").trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...ADDED_USERS_RELATIVE_DEFAULT.split("/"));
}

function readAddedUsersFile(): OffboardingReviewAddedUsersFile {
  const file = getAddedUsersAbsolutePath();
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

export function loadOffboardingReviewAddedUsers(): OffboardingReviewAddedUserEntry[] {
  return readAddedUsersFile().entries;
}

export async function appendOffboardingReviewAddedUser(
  entry: Omit<OffboardingReviewAddedUserEntry, "addedAtIso"> & { addedAtIso?: string },
): Promise<OffboardingReviewAddedUserEntry> {
  const file = readAddedUsersFile();
  const userId = entry.userId.trim();
  const normalizedEmail = entry.email?.trim().toLowerCase() ?? null;
  const nextEntry: OffboardingReviewAddedUserEntry = {
    userId,
    email: normalizedEmail,
    displayName: entry.displayName.trim(),
    notes: entry.notes?.trim() || null,
    addedAtIso: entry.addedAtIso ?? new Date().toISOString(),
  };

  const existingIndex = file.entries.findIndex(
    (row) =>
      row.userId.toLowerCase() === userId.toLowerCase() ||
      (normalizedEmail &&
        row.email?.toLowerCase() === normalizedEmail &&
        normalizedEmail.length > 0),
  );

  if (existingIndex >= 0) {
    file.entries[existingIndex] = {
      ...file.entries[existingIndex]!,
      ...nextEntry,
      addedAtIso: file.entries[existingIndex]!.addedAtIso,
    };
  } else {
    file.entries.push(nextEntry);
  }

  file.updatedAtIso = new Date().toISOString();
  const outPath = getAddedUsersAbsolutePath();
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
  return existingIndex >= 0 ? file.entries[existingIndex]! : nextEntry;
}
