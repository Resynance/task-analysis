import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  appendCoreTeamApplicantRecord,
  loadCoreTeamApplicantRecords,
} from "@/lib/core-team-applications-applicants";
import type {
  CoreTeamApplicationsShortlistStatus,
  CoreTeamShortlistDimensionKey,
  CoreTeamShortlistDimensionScores,
  CoreTeamShortlistEntry,
  CoreTeamShortlistImportResult,
} from "@/lib/core-team-applications-shortlist-types";
import { CORE_TEAM_SHORTLIST_DIMENSION_ORDER } from "@/lib/core-team-applications-shortlist-types";
import { parseCsvToRows } from "@/lib/dataset/csv-rfc4180";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

const ENTRIES_RELATIVE = "projects/core-team-applications/shortlist-entries.json";
const CSV_RELATIVE = "projects/core-team-applications/shortlist_AB.csv";

const DIMENSION_HEADER_TO_KEY: Record<string, CoreTeamShortlistDimensionKey> = {
  "d1 exp": "d1Exp",
  "d2 mentor": "d2Mentor",
  "d3 scenario": "d3Scenario",
  "d4 stress": "d4Stress",
  "d5 detail": "d5Detail",
  "d6 adapt": "d6Adapt",
  "d7 group": "d7Group",
  "d8 fit": "d8Fit",
};

type ShortlistEntriesFile = {
  updatedAtIso: string;
  sourceCsvPath: string | null;
  entries: CoreTeamShortlistEntry[];
};

function normalizeEmail(value: string | null | undefined): string | null {
  const email = value?.trim().toLowerCase();
  return email && email.includes("@") ? email : null;
}

function cell(row: string[], index: number): string {
  return index >= 0 && index < row.length ? row[index]!.trim() : "";
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseOptionalInt(raw: string): number | null {
  const parsed = parseOptionalNumber(raw);
  if (parsed == null) return null;
  return Number.isInteger(parsed) ? parsed : Math.trunc(parsed);
}

function emptyDimensionScores(): CoreTeamShortlistDimensionScores {
  return {
    d1Exp: null,
    d2Mentor: null,
    d3Scenario: null,
    d4Stress: null,
    d5Detail: null,
    d6Adapt: null,
    d7Group: null,
    d8Fit: null,
  };
}

function dimensionKeyForHeader(header: string): CoreTeamShortlistDimensionKey | null {
  return DIMENSION_HEADER_TO_KEY[header.trim().toLowerCase()] ?? null;
}

export function parseCoreTeamShortlistCsv(content: string): CoreTeamShortlistEntry[] {
  const rows = parseCsvToRows(content).filter((row) => row.some((value) => value.trim()));
  if (rows.length < 2) return [];

  const header = rows[0]!.map((value) => value.trim());
  const rankIdx = header.findIndex((value) => value.toLowerCase() === "rank");
  const totalIdx = header.findIndex((value) => value.toLowerCase() === "total");
  const tierIdx = header.findIndex((value) => value.toLowerCase() === "tier");
  const nameIdx = header.findIndex((value) => value.toLowerCase() === "name");
  const emailIdx = header.findIndex((value) => value.toLowerCase() === "email");
  const notesIdx = header.findIndex((value) => value.toLowerCase() === "notes");

  if (emailIdx < 0) {
    throw new Error("Shortlist CSV must include an Email column.");
  }

  const dimensionIdxByKey = new Map<CoreTeamShortlistDimensionKey, number>();
  for (let i = 0; i < header.length; i += 1) {
    const key = dimensionKeyForHeader(header[i]!);
    if (key) dimensionIdxByKey.set(key, i);
  }

  const parsed: CoreTeamShortlistEntry[] = [];

  for (const row of rows.slice(1)) {
    const email = normalizeEmail(cell(row, emailIdx));
    if (!email) continue;

    const dimensions = emptyDimensionScores();
    for (const key of CORE_TEAM_SHORTLIST_DIMENSION_ORDER) {
      const idx = dimensionIdxByKey.get(key);
      dimensions[key] = idx == null ? null : parseOptionalNumber(cell(row, idx));
    }

    parsed.push({
      email,
      name: nameIdx >= 0 ? cell(row, nameIdx) || email : email,
      rank: rankIdx >= 0 ? parseOptionalInt(cell(row, rankIdx)) : null,
      total: totalIdx >= 0 ? parseOptionalNumber(cell(row, totalIdx)) : null,
      tier: tierIdx >= 0 ? cell(row, tierIdx) || null : null,
      dimensions,
      notes: notesIdx >= 0 ? cell(row, notesIdx) || null : null,
    });
  }

  parsed.sort((a, b) => {
    const ar = a.rank ?? Number.POSITIVE_INFINITY;
    const br = b.rank ?? Number.POSITIVE_INFINITY;
    if (ar !== br) return ar - br;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  const latestByEmail = new Map<string, CoreTeamShortlistEntry>();
  for (const entry of parsed) {
    latestByEmail.set(entry.email, entry);
  }

  return [...latestByEmail.values()].sort((a, b) => {
    const ar = a.rank ?? Number.POSITIVE_INFINITY;
    const br = b.rank ?? Number.POSITIVE_INFINITY;
    if (ar !== br) return ar - br;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
}

export function getCoreTeamShortlistCsvAbsolutePath(): string {
  const configured = process.env.TASK_ANALYSIS_CORE_TEAM_SHORTLIST_CSV?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...CSV_RELATIVE.split("/"));
}

function getShortlistEntriesAbsolutePath(): string {
  const configured = process.env.TASK_ANALYSIS_CORE_TEAM_SHORTLIST_ENTRIES_JSON?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...ENTRIES_RELATIVE.split("/"));
}

function readShortlistEntriesFile(): ShortlistEntriesFile {
  const file = getShortlistEntriesAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), sourceCsvPath: null, entries: [] };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<ShortlistEntriesFile>;
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      sourceCsvPath:
        typeof parsed.sourceCsvPath === "string" ? parsed.sourceCsvPath : null,
      entries: entries.filter(
        (entry): entry is CoreTeamShortlistEntry =>
          typeof entry === "object" &&
          entry !== null &&
          typeof (entry as CoreTeamShortlistEntry).email === "string" &&
          typeof (entry as CoreTeamShortlistEntry).name === "string" &&
          typeof (entry as CoreTeamShortlistEntry).dimensions === "object",
      ),
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), sourceCsvPath: null, entries: [] };
  }
}

export function loadCoreTeamShortlistEntries(): CoreTeamShortlistEntry[] {
  return readShortlistEntriesFile().entries;
}

export function loadCoreTeamShortlistByEmail(): Map<string, CoreTeamShortlistEntry> {
  const map = new Map<string, CoreTeamShortlistEntry>();
  for (const entry of loadCoreTeamShortlistEntries()) {
    map.set(entry.email.toLowerCase(), entry);
  }
  return map;
}

export function loadCoreTeamShortlistForApplicant(input: {
  email: string | null;
}): CoreTeamShortlistEntry | null {
  const email = normalizeEmail(input.email);
  if (!email) return null;
  return loadCoreTeamShortlistByEmail().get(email) ?? null;
}

export function getCoreTeamShortlistStatus(): CoreTeamApplicationsShortlistStatus {
  const file = readShortlistEntriesFile();
  const entriesFilePath = getShortlistEntriesAbsolutePath();
  const defaultCsvPath = getCoreTeamShortlistCsvAbsolutePath();
  return {
    entriesFilePath,
    entriesFileExists: existsSync(entriesFilePath),
    entryCount: file.entries.length,
    updatedAtIso: file.entries.length > 0 ? file.updatedAtIso : null,
    defaultCsvPath,
    defaultCsvExists: existsSync(defaultCsvPath),
  };
}

async function writeShortlistEntriesFile(
  input: Omit<ShortlistEntriesFile, "updatedAtIso">,
): Promise<string> {
  const outPath = getShortlistEntriesAbsolutePath();
  const payload: ShortlistEntriesFile = {
    ...input,
    updatedAtIso: new Date().toISOString(),
  };
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return outPath;
}

function resolveProfileByEmail(email: string): {
  userId: string;
  displayName: string;
  email: string | null;
} | null {
  const normalized = email.toLowerCase();
  const profile = loadUserLookupProfiles().find(
    (row) => row.email?.trim().toLowerCase() === normalized,
  );
  if (!profile) return null;
  return {
    userId: profile.id,
    displayName: profile.fullName,
    email: profile.email,
  };
}

function isUuidLikeDisplayName(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

export async function importCoreTeamShortlist(input: {
  csvPath?: string | null;
  syncApplicants?: boolean;
}): Promise<CoreTeamShortlistImportResult> {
  const csvPath = input.csvPath?.trim() || getCoreTeamShortlistCsvAbsolutePath();
  if (!existsSync(csvPath)) {
    throw new Error(`Shortlist CSV not found at ${csvPath}`);
  }

  const entries = parseCoreTeamShortlistCsv(readFileSync(csvPath, "utf8"));
  const entriesFilePath = await writeShortlistEntriesFile({
    sourceCsvPath: csvPath,
    entries,
  });

  let applicantsAdded = 0;
  let applicantsAlreadyListed = 0;
  const unmatchedEmails: string[] = [];

  if (input.syncApplicants !== false) {
    const existingEmails = new Set(
      loadCoreTeamApplicantRecords()
        .map((row) => normalizeEmail(row.email))
        .filter((email): email is string => Boolean(email)),
    );

    for (const entry of entries) {
      const profile = resolveProfileByEmail(entry.email);
      if (!profile) {
        unmatchedEmails.push(entry.email);
        continue;
      }

      const displayName =
        entry.name.trim() && !isUuidLikeDisplayName(entry.name)
          ? entry.name.trim()
          : profile.displayName;

      const notes = [
        entry.rank != null ? `Shortlist rank ${entry.rank}` : null,
        entry.tier ? `Tier ${entry.tier}` : null,
        entry.total != null ? `Total ${entry.total}` : null,
      ]
        .filter(Boolean)
        .join(" · ");

      const wasListed = existingEmails.has(entry.email);

      const { alreadyListed } = await appendCoreTeamApplicantRecord({
        userId: profile.userId,
        displayName,
        email: entry.email,
        notes: wasListed ? null : notes || "Shortlist import.",
      });

      if (alreadyListed || existingEmails.has(entry.email)) {
        applicantsAlreadyListed += 1;
      } else {
        applicantsAdded += 1;
        existingEmails.add(entry.email);
      }
    }
  }

  return {
    entryCount: entries.length,
    entriesSaved: entries.length,
    applicantsAdded,
    applicantsAlreadyListed,
    unmatchedEmails,
    entriesFilePath,
    sourceCsvPath: csvPath,
  };
}
