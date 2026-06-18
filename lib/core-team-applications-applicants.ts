import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { normalizeManualSlackUserIds } from "@/lib/core-team-applications-slack-user-ids";

export type CoreTeamApplicantRecord = {
  userId: string;
  displayName: string;
  email: string | null;
  notes: string | null;
  /** Manual Slack member ids (`U…`) used when Fleet/archive matching fails. */
  slackUserIds?: string[];
  addedAtIso: string;
};

type CoreTeamApplicantsFile = {
  updatedAtIso: string;
  entries: CoreTeamApplicantRecord[];
};

const RELATIVE_DEFAULT = "projects/core-team-applications/applicants.json";

export function getCoreTeamApplicantsAbsolutePath(): string {
  const configured = process.env.TASK_ANALYSIS_CORE_TEAM_APPLICANTS_JSON?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...RELATIVE_DEFAULT.split("/"));
}

function readApplicantsFile(): CoreTeamApplicantsFile {
  const file = getCoreTeamApplicantsAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), entries: [] };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<CoreTeamApplicantsFile>;
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      entries: entries
        .filter(
          (entry): entry is CoreTeamApplicantRecord =>
            typeof entry === "object" &&
            entry !== null &&
            typeof (entry as CoreTeamApplicantRecord).userId === "string" &&
            (entry as CoreTeamApplicantRecord).userId.trim().length > 0 &&
            typeof (entry as CoreTeamApplicantRecord).displayName === "string",
        )
        .map((entry) => ({
          ...entry,
          slackUserIds: normalizeManualSlackUserIds(entry.slackUserIds),
        })),
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), entries: [] };
  }
}

export function loadCoreTeamApplicantRecords(): CoreTeamApplicantRecord[] {
  return readApplicantsFile().entries;
}

export async function appendCoreTeamApplicantRecord(
  entry: Omit<CoreTeamApplicantRecord, "addedAtIso"> & { addedAtIso?: string },
): Promise<{ record: CoreTeamApplicantRecord; alreadyListed: boolean }> {
  const file = readApplicantsFile();
  const userId = entry.userId.trim();
  const normalizedEmail = entry.email?.trim().toLowerCase() ?? null;

  const nextRecord: CoreTeamApplicantRecord = {
    userId,
    displayName: entry.displayName.trim(),
    email: normalizedEmail,
    notes: entry.notes?.trim() || null,
    slackUserIds: normalizeManualSlackUserIds(entry.slackUserIds),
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
    const previous = file.entries[existingIndex]!;
    file.entries[existingIndex] = {
      ...previous,
      displayName: nextRecord.displayName || previous.displayName,
      email: nextRecord.email ?? previous.email,
      notes: nextRecord.notes ?? previous.notes,
      slackUserIds:
        nextRecord.slackUserIds.length > 0
          ? nextRecord.slackUserIds
          : previous.slackUserIds ?? [],
    };
    await writeApplicantsFile(file);
    return { record: file.entries[existingIndex]!, alreadyListed: true };
  }

  file.entries.push(nextRecord);
  await writeApplicantsFile(file);
  return { record: nextRecord, alreadyListed: false };
}

export async function updateCoreTeamApplicantSlackUserIds(
  userId: string,
  slackUserIds: string[],
): Promise<CoreTeamApplicantRecord | null> {
  const normalized = userId.trim().toLowerCase();
  if (!normalized) return null;

  const file = readApplicantsFile();
  const index = file.entries.findIndex(
    (row) => row.userId.trim().toLowerCase() === normalized,
  );
  if (index < 0) return null;

  const previous = file.entries[index]!;
  file.entries[index] = {
    ...previous,
    slackUserIds: normalizeManualSlackUserIds(slackUserIds),
  };
  await writeApplicantsFile(file);
  return file.entries[index]!;
}

export async function removeCoreTeamApplicantRecord(userId: string): Promise<boolean> {
  const normalized = userId.trim().toLowerCase();
  if (!normalized) return false;

  const file = readApplicantsFile();
  const nextEntries = file.entries.filter(
    (row) => row.userId.trim().toLowerCase() !== normalized,
  );
  if (nextEntries.length === file.entries.length) return false;

  file.entries = nextEntries;
  await writeApplicantsFile(file);
  return true;
}

async function writeApplicantsFile(file: CoreTeamApplicantsFile): Promise<void> {
  const outPath = getCoreTeamApplicantsAbsolutePath();
  file.updatedAtIso = new Date().toISOString();
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
}
