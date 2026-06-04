import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { updateOffboardingReviewAddedUserNotes } from "@/lib/offboarding-review-added-users";
import {
  getOffboardingReviewUserNotesAbsolutePath,
  type OffboardingReviewRoster,
} from "@/lib/offboarding-review-roster";
import { offboardingUserStatusStorageKey } from "@/lib/offboarding-review-user-statuses";

type OffboardingReviewUserNotesFile = {
  updatedAtIso: string;
  byUserKey: Record<string, string | null>;
};

function readUserNotesFile(roster: OffboardingReviewRoster): OffboardingReviewUserNotesFile {
  const filePath = getOffboardingReviewUserNotesAbsolutePath(roster);
  if (!existsSync(filePath)) {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as Partial<
      OffboardingReviewUserNotesFile
    >;
    const byUserKey: Record<string, string | null> = {};
    if (parsed.byUserKey && typeof parsed.byUserKey === "object") {
      for (const [key, value] of Object.entries(parsed.byUserKey)) {
        if (value === null) {
          byUserKey[key] = null;
          continue;
        }
        if (typeof value === "string") {
          byUserKey[key] = value.trim() || null;
        }
      }
    }
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      byUserKey,
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
}

export function loadOffboardingReviewUserNotes(
  roster: OffboardingReviewRoster = "task_writers",
): Record<string, string | null> {
  return readUserNotesFile(roster).byUserKey;
}

async function upsertOffboardingReviewUserNotesOverride(
  roster: OffboardingReviewRoster,
  userKey: string,
  notes: string | null,
): Promise<void> {
  const file = readUserNotesFile(roster);
  file.byUserKey[userKey] = notes;
  file.updatedAtIso = new Date().toISOString();
  const outPath = getOffboardingReviewUserNotesAbsolutePath(roster);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
}

export async function upsertOffboardingReviewUserNotes(input: {
  roster?: OffboardingReviewRoster;
  userId: string | null;
  csvEmail: string | null;
  rowId: string;
  notes: string | null;
}): Promise<{ userKey: string; notes: string | null }> {
  const roster = input.roster ?? "task_writers";
  const userKey = offboardingUserStatusStorageKey(input);
  const notes = input.notes?.trim() || null;

  if (input.userId?.trim()) {
    const updatedManual = await updateOffboardingReviewAddedUserNotes(
      input.userId.trim(),
      notes,
      roster,
    );
    if (updatedManual) {
      return { userKey, notes };
    }
  }

  await upsertOffboardingReviewUserNotesOverride(roster, userKey, notes);
  return { userKey, notes };
}
