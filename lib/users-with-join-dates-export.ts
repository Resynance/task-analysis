import { existsSync, readFileSync, statSync } from "node:fs";
import {
  getUsersWithJoinDatesJsonAbsolute,
  getUsersWithJoinDatesJsonRelative,
} from "@/lib/repo-paths";

type RawMember = {
  id?: unknown;
  full_name?: unknown;
  email?: unknown;
  date_joined?: unknown;
  date_joined_raw?: unknown;
};

type RawFile = {
  total?: unknown;
  members?: unknown;
};

export type UsersWithJoinDatesMember = {
  id: string;
  email: string;
  displayName: string;
  dateJoinedLabel: string | null;
  dateJoinedIso: string | null;
};

export type UsersWithJoinDatesExport = {
  fileRelativePath: string;
  fileAbsolutePath: string;
  fileExists: boolean;
  sourceTotal: number | null;
  members: UsersWithJoinDatesMember[];
};

let cached: { mtimeMs: number; data: UsersWithJoinDatesExport } | null = null;

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function numberValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function normalizeJoinIso(raw: string | null): string | null {
  if (!raw) return null;
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toISOString();
}

function normalizeMember(raw: RawMember): UsersWithJoinDatesMember | null {
  const id = stringValue(raw.id);
  const email = stringValue(raw.email)?.toLowerCase() ?? null;
  if (!id || !email) return null;
  const dateJoinedRaw = stringValue(raw.date_joined_raw);
  return {
    id,
    email,
    displayName: stringValue(raw.full_name) ?? email,
    dateJoinedLabel: stringValue(raw.date_joined),
    dateJoinedIso: normalizeJoinIso(dateJoinedRaw),
  };
}

/** Parse export JSON (for tests and tooling). */
export function parseUsersWithJoinDatesFileContent(
  content: string,
): Omit<UsersWithJoinDatesExport, "fileRelativePath" | "fileAbsolutePath" | "fileExists"> {
  const raw = JSON.parse(content) as RawFile;
  const members = (Array.isArray(raw.members) ? raw.members : [])
    .map((item) => normalizeMember(item as RawMember))
    .filter((member): member is UsersWithJoinDatesMember => member != null);
  return {
    sourceTotal: numberValue(raw.total) ?? members.length,
    members,
  };
}

/** Load `users/users_with_join_dates.json` (Fleet export). Cached by file mtime. */
export function loadUsersWithJoinDatesExport(): UsersWithJoinDatesExport {
  const fileRelativePath = getUsersWithJoinDatesJsonRelative();
  const fileAbsolutePath = getUsersWithJoinDatesJsonAbsolute();
  if (!existsSync(fileAbsolutePath)) {
    cached = null;
    return {
      fileRelativePath,
      fileAbsolutePath,
      fileExists: false,
      sourceTotal: null,
      members: [],
    };
  }

  const st = statSync(fileAbsolutePath);
  if (cached && cached.mtimeMs === st.mtimeMs) {
    return cached.data;
  }

  try {
    const parsed = parseUsersWithJoinDatesFileContent(readFileSync(fileAbsolutePath, "utf8"));
    const data: UsersWithJoinDatesExport = {
      fileRelativePath,
      fileAbsolutePath,
      fileExists: true,
      ...parsed,
    };
    cached = { mtimeMs: st.mtimeMs, data };
    return data;
  } catch {
    cached = null;
    return {
      fileRelativePath,
      fileAbsolutePath,
      fileExists: false,
      sourceTotal: null,
      members: [],
    };
  }
}

/** Email → member (members with a parsed join ISO only). */
export function usersWithJoinDatesByEmail(
  exportData: UsersWithJoinDatesExport = loadUsersWithJoinDatesExport(),
): Map<string, UsersWithJoinDatesMember> {
  const map = new Map<string, UsersWithJoinDatesMember>();
  for (const member of exportData.members) {
    if (!member.dateJoinedIso) continue;
    map.set(member.email.toLowerCase(), member);
  }
  return map;
}
