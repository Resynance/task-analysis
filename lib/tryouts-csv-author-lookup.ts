/**
 * Fall back to disk `prompts/tryouts.csv` (or `Prompts/tryouts.csv`) when prompt `extra` lacks
 * author email but the task is from the tryouts import.
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  normalizeCsvHeader,
  parseCsvToRows,
} from "@/lib/dataset/csv-rfc4180";
import { TRYOUTS_PROJECT_SLUG } from "@/lib/task-project";

function pickTrimmed(obj: Record<string, string>, ...keys: string[]): string {
  for (const k of keys) {
    const v = obj[k]?.trim();
    if (v) return v;
  }
  return "";
}

export function isTryoutsImportExtra(extra: unknown): boolean {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) {
    return false;
  }
  const ipk = (extra as Record<string, unknown>).import_project_key;
  return (
    typeof ipk === "string" && ipk.trim().toLowerCase() === TRYOUTS_PROJECT_SLUG
  );
}

function resolveTryoutsCsvPath(rootDir = process.cwd()): string | null {
  for (const rel of ["prompts/tryouts.csv", "Prompts/tryouts.csv"] as const) {
    const abs = path.join(rootDir, ...rel.split("/"));
    if (existsSync(abs)) return abs;
  }
  return null;
}

export type TryoutsCsvAuthorRow = {
  email: string | null;
  name: string | null;
};

let cached: { path: string; mtimeMs: number; byId: Map<string, TryoutsCsvAuthorRow> } | null =
  null;

/**
 * Map `created_by_id` (lowercase) → author row from the latest `tryouts.csv` on disk.
 * Empty map when the file is missing.
 */
export function loadTryoutsCsvAuthorById(rootDir = process.cwd()): Map<string, TryoutsCsvAuthorRow> {
  const filePath = resolveTryoutsCsvPath(rootDir);
  if (!filePath) {
    cached = null;
    return new Map();
  }
  const st = statSync(filePath);
  if (cached && cached.path === filePath && cached.mtimeMs === st.mtimeMs) {
    return cached.byId;
  }

  let raw = readFileSync(filePath, "utf8");
  if (raw.charCodeAt(0) === 0xfeff) {
    raw = raw.slice(1);
  }
  const rows = parseCsvToRows(raw);
  if (rows.length < 2) {
    cached = { path: filePath, mtimeMs: st.mtimeMs, byId: new Map() };
    return cached.byId;
  }

  const headers = rows[0].map(normalizeCsvHeader);
  const byId = new Map<string, TryoutsCsvAuthorRow>();

  for (let i = 1; i < rows.length; i += 1) {
    const line = rows[i];
    if (line.every((c) => (c ?? "").trim() === "")) continue;

    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      obj[headers[c]] = line[c] ?? "";
    }

    const authorId = pickTrimmed(
      obj,
      "created_by_id",
      "created_by",
      "author_id",
    ).toLowerCase();
    if (!authorId) continue;

    const emailRaw = pickTrimmed(
      obj,
      "created_by_email",
      "author_email",
      "email",
    ).toLowerCase();
    const email =
      emailRaw.includes("@") ? emailRaw : null;
    const name = pickTrimmed(
      obj,
      "created_by_name",
      "author_name",
      "full_name",
    ) || null;

    const prev = byId.get(authorId);
    if (!prev) {
      byId.set(authorId, { email, name });
    } else {
      byId.set(authorId, {
        email: prev.email ?? email,
        name: prev.name ?? name,
      });
    }
  }

  cached = { path: filePath, mtimeMs: st.mtimeMs, byId };
  return byId;
}

export function lookupTryoutsCsvAuthor(
  userId: string,
  rootDir = process.cwd(),
): TryoutsCsvAuthorRow | null {
  const map = loadTryoutsCsvAuthorById(rootDir);
  return map.get(userId.toLowerCase()) ?? null;
}
