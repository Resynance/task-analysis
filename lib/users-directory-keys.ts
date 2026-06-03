/**
 * Client-safe user-directory key helpers (no Prisma / fs).
 * Server aggregation lives in `@/lib/users-directory`.
 */

import { isValidAuthorDisplayName } from "@/lib/author-display";

export type ParsedUserKey =
  | { kind: "id"; value: string }
  | { kind: "email"; value: string }
  | { kind: "name"; value: string }
  | { kind: "unknown"; value: "unknown" };

export type UserDirectoryEntry = {
  /** Stable key, e.g. `id:…`, `email:…`, `name:…` (not URL-encoded). */
  key: string;
  displayName: string;
  /** Email from feedback rows for this user bucket, if any. */
  contactEmail: string | null;
  promptCount: number;
  feedbackCount: number;
};

export function filterUserDirectoryByNameOrEmail(
  entries: UserDirectoryEntry[],
  query: string | undefined,
): UserDirectoryEntry[] {
  const q = query?.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter((u) => {
    if (u.displayName.toLowerCase().includes(q)) return true;
    if (u.contactEmail?.toLowerCase().includes(q)) return true;
    if (u.key.toLowerCase().includes(q)) return true;
    return false;
  });
}

/** Encode for use in `/users/[userKey]` (path segment). */
export function encodeUserKeyForPath(key: string): string {
  return encodeURIComponent(key);
}

export function parseUserKeyFromParam(param: string): ParsedUserKey | null {
  const key = decodeURIComponent(param);
  if (key === "unknown") return { kind: "unknown", value: "unknown" };
  if (key.startsWith("id:")) {
    const value = key.slice(3).trim();
    return value ? { kind: "id", value } : null;
  }
  if (key.startsWith("email:")) {
    const value = key.slice(6).trim();
    return value ? { kind: "email", value } : null;
  }
  if (key.startsWith("name:")) {
    const value = key.slice(5).trim();
    return value ? { kind: "name", value } : null;
  }
  return null;
}

export function formatUserKey(parsed: ParsedUserKey): string {
  if (parsed.kind === "unknown") return "unknown";
  if (parsed.kind === "id") return `id:${parsed.value}`;
  if (parsed.kind === "email") return `email:${parsed.value}`;
  return `name:${parsed.value}`;
}

export function canonicalKeyFromFeedbackSlice(r: {
  createdById: string | null;
  createdByEmail: string | null;
  createdByName: string | null;
}): string {
  const id = r.createdById?.trim();
  if (id) return `id:${id.toLowerCase()}`;
  const email = r.createdByEmail?.trim();
  if (email) return `email:${email.toLowerCase()}`;
  const name = r.createdByName?.trim();
  if (name) return `name:${name.toLowerCase()}`;
  return "unknown";
}

export function normalizeCanonicalUserKeyString(key: string): string {
  const t = key.trim();
  if (!t) return "unknown";
  const lower = t.toLowerCase();
  if (lower === "unknown") return "unknown";
  if (lower.startsWith("id:")) {
    const v = t.slice(3).trim().toLowerCase();
    return v ? `id:${v}` : "unknown";
  }
  if (lower.startsWith("email:")) {
    const v = t.slice(6).trim().toLowerCase();
    return v ? `email:${v}` : "unknown";
  }
  if (lower.startsWith("name:")) {
    const v = t.slice(5).trim().toLowerCase();
    return v ? `name:${v}` : "unknown";
  }
  return "unknown";
}

export function canonicalUserKeyFromQaGroupKey(groupKey: string): string {
  return normalizeCanonicalUserKeyString(groupKey);
}

export function userProfileHrefFromQaGroupKey(groupKey: string): string {
  return `/users/${encodeUserKeyForPath(canonicalUserKeyFromQaGroupKey(groupKey))}`;
}

export function getDisplayNameForUserKey(
  key: string,
  nameByUserId: Map<string, string>,
): string {
  if (key === "unknown") return "Unknown";
  if (key.startsWith("id:")) {
    const raw = key.slice(3);
    const resolved = nameByUserId.get(raw.toLowerCase());
    if (isValidAuthorDisplayName(resolved)) return resolved!.trim();
    return raw;
  }
  if (key.startsWith("email:")) return key.slice(6);
  if (key.startsWith("name:")) return key.slice(5);
  return key;
}

export function resolveDisplayName(
  key: string,
  candidate: { name?: string; email?: string; id?: string },
  nameByUserId: Map<string, string>,
): string {
  if (candidate.name && candidate.name.trim()) return candidate.name.trim();
  if (candidate.email && candidate.email.trim()) return candidate.email.trim();
  if (candidate.id && candidate.id.trim()) {
    const id = candidate.id.trim();
    const fromMap = nameByUserId.get(id.toLowerCase());
    if (isValidAuthorDisplayName(fromMap)) return fromMap!.trim();
    return id;
  }
  return getDisplayNameForUserKey(key, nameByUserId);
}

export function secondaryContactEmailLine(opts: {
  key: string;
  displayName: string;
  contactEmail: string | null | undefined;
}): string | null {
  const email = opts.contactEmail?.trim();
  if (!email) return null;
  if (opts.key.startsWith("email:")) return null;
  if (opts.key === "unknown") return null;
  if (email.toLowerCase() === opts.displayName.trim().toLowerCase()) return null;
  if (opts.key.startsWith("id:")) {
    const rawId = opts.key.slice(3).trim();
    if (opts.displayName.trim().toLowerCase() === rawId.toLowerCase()) return null;
    return email;
  }
  if (opts.key.startsWith("name:")) return email;
  return null;
}
