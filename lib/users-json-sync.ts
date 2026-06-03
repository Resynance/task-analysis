import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { TaskRow } from "@/lib/dataset/prompts-json";

export const USERS_JSON_REL = ["users", "users.json"] as const;

export type UsersJsonMember = {
  id: string;
  full_name: string;
  email: string | null;
};

type UsersJsonFile = {
  members: UsersJsonMember[];
};

export type UsersJsonSyncResult = {
  usersJsonPath: string;
  fileExisted: boolean;
  added: number;
  updated: number;
  total: number;
  candidatesSeen: number;
};

export function getUsersJsonPath(rootDir = process.cwd()): string {
  return path.join(rootDir, ...USERS_JSON_REL);
}

function parseUsersJsonFile(content: string): UsersJsonFile {
  const raw = JSON.parse(content) as { members?: unknown };
  const members: UsersJsonMember[] = [];
  for (const item of Array.isArray(raw.members) ? raw.members : []) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const id = typeof o.id === "string" ? o.id.trim() : "";
    const full_name =
      typeof o.full_name === "string"
        ? o.full_name.trim()
        : typeof o.fullName === "string"
          ? o.fullName.trim()
          : "";
    const emailRaw =
      typeof o.email === "string"
        ? o.email.trim()
        : o.email == null
          ? ""
          : String(o.email).trim();
    if (!id || !full_name) continue;
    members.push({
      id,
      full_name,
      email: emailRaw || null,
    });
  }
  return { members };
}

function loadUsersJsonFile(usersJsonPath: string): UsersJsonFile {
  if (!existsSync(usersJsonPath)) {
    return { members: [] };
  }
  return parseUsersJsonFile(readFileSync(usersJsonPath, "utf8"));
}

function writeUsersJsonFile(usersJsonPath: string, file: UsersJsonFile): void {
  const dir = path.dirname(usersJsonPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  const sorted = [...file.members].sort((a, b) =>
    a.full_name.localeCompare(b.full_name) || a.id.localeCompare(b.id),
  );
  writeFileSync(
    usersJsonPath,
    `${JSON.stringify({ members: sorted }, null, 2)}\n`,
    "utf8",
  );
}

/** Merge author fields from import rows (e.g. tryouts.csv `created_by_*` columns). */
export function collectAuthorCandidatesFromTaskRows(
  rows: TaskRow[],
): UsersJsonMember[] {
  const byId = new Map<string, UsersJsonMember>();

  for (const row of rows) {
    const id = row.created_by?.trim();
    if (!id) continue;
    const key = id.toLowerCase();
    const name = row.created_by_name?.trim() || row.created_by_email?.trim() || id;
    const email = normalizeEmail(row.created_by_email);

    const existing = byId.get(key);
    if (!existing) {
      byId.set(key, { id, full_name: name, email });
      continue;
    }
    byId.set(key, mergeMember(existing, { id, full_name: name, email }));
  }

  return [...byId.values()];
}

function normalizeEmail(raw: string | undefined): string | null {
  const email = raw?.trim().toLowerCase();
  return email && email.includes("@") ? email : null;
}

function mergeMember(
  existing: UsersJsonMember,
  incoming: UsersJsonMember,
): UsersJsonMember {
  const full_name =
    incoming.full_name.length > existing.full_name.length
      ? incoming.full_name
      : existing.full_name;
  const email = existing.email ?? incoming.email;
  return {
    id: existing.id,
    full_name,
    email,
  };
}

/**
 * Ensure every candidate exists in `users/users.json`. Adds missing members; fills blank
 * emails on existing rows when the import provides one. Never overwrites a non-empty email.
 */
export function syncUsersJsonMembers(
  candidates: UsersJsonMember[],
  options?: { usersJsonPath?: string; rootDir?: string },
): UsersJsonSyncResult {
  const usersJsonPath =
    options?.usersJsonPath ?? getUsersJsonPath(options?.rootDir ?? process.cwd());
  const fileExisted = existsSync(usersJsonPath);
  const file = loadUsersJsonFile(usersJsonPath);
  const byId = new Map<string, UsersJsonMember>();
  for (const member of file.members) {
    byId.set(member.id.toLowerCase(), member);
  }

  let added = 0;
  let updated = 0;

  for (const candidate of candidates) {
    const key = candidate.id.toLowerCase();
    const existing = byId.get(key);
    if (!existing) {
      byId.set(key, {
        id: candidate.id,
        full_name: candidate.full_name,
        email: candidate.email,
      });
      added += 1;
      continue;
    }
    const merged = mergeMember(existing, candidate);
    const changed =
      merged.full_name !== existing.full_name || merged.email !== existing.email;
    if (changed) {
      byId.set(key, merged);
      updated += 1;
    }
  }

  writeUsersJsonFile(usersJsonPath, { members: [...byId.values()] });

  return {
    usersJsonPath,
    fileExisted,
    added,
    updated,
    total: byId.size,
    candidatesSeen: candidates.length,
  };
}

/** Collect authors from parsed import rows and merge into `users/users.json`. */
export function syncUsersFromPromptImportRows(
  rows: Array<{ row: TaskRow }>,
  options?: { usersJsonPath?: string; rootDir?: string },
): UsersJsonSyncResult {
  const candidates = collectAuthorCandidatesFromTaskRows(rows.map((r) => r.row));
  return syncUsersJsonMembers(candidates, options);
}
