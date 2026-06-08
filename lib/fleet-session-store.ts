import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  accessTokenExpiresAtFromSession,
  extractSupabaseSessionFromCookie,
  listSupabaseCookieRefs,
  cookiePairs,
} from "@/lib/fleet-session-auth";

export const FLEET_SESSION_FILE_VERSION = 1 as const;

export type FleetSessionFile = {
  version: typeof FLEET_SESSION_FILE_VERSION;
  cookie: string;
  supabaseRef: string | null;
  savedAtIso: string;
  refreshedAtIso: string | null;
  accessTokenExpiresAt: number | null;
};

export const FLEET_SESSION_RELATIVE_DEFAULT = "projects/.fleet-session.json";

let cached: { path: string; mtimeMs: number; data: FleetSessionFile } | null = null;

export function getFleetSessionFileAbsolute(rootDir = process.cwd()): string {
  const configured = process.env.FLEET_SESSION_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(rootDir, configured);
  }
  return path.join(rootDir, FLEET_SESSION_RELATIVE_DEFAULT);
}

function inferSupabaseRef(cookie: string, explicitRef?: string | null): string | null {
  const trimmed = explicitRef?.trim();
  if (trimmed) return trimmed;
  const parsed = extractSupabaseSessionFromCookie(cookie);
  if (parsed) return parsed.ref;
  const refs = listSupabaseCookieRefs(cookiePairs(cookie));
  return refs[0] ?? null;
}

export function buildFleetSessionFile(input: {
  cookie: string;
  supabaseRef?: string | null;
  savedAtIso?: string;
  refreshedAtIso?: string | null;
}): FleetSessionFile {
  const cookie = input.cookie.trim();
  const parsed = extractSupabaseSessionFromCookie(cookie, {
    supabaseRef: input.supabaseRef,
  });
  const expiresAt = parsed ? accessTokenExpiresAtFromSession(parsed.session) : null;

  return {
    version: FLEET_SESSION_FILE_VERSION,
    cookie,
    supabaseRef: inferSupabaseRef(cookie, input.supabaseRef),
    savedAtIso: input.savedAtIso ?? new Date().toISOString(),
    refreshedAtIso: input.refreshedAtIso ?? null,
    accessTokenExpiresAt: expiresAt,
  };
}

export function loadFleetSessionFile(
  rootDir = process.cwd(),
): FleetSessionFile | null {
  const filePath = getFleetSessionFileAbsolute(rootDir);
  if (!existsSync(filePath)) {
    cached = null;
    return null;
  }

  const mtimeMs = statSync(filePath).mtimeMs;
  if (cached && cached.path === filePath && cached.mtimeMs === mtimeMs) {
    return cached.data;
  }

  try {
    const raw = readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<FleetSessionFile>;
    if (parsed.version !== FLEET_SESSION_FILE_VERSION) {
      throw new Error(`Unsupported fleet session file version: ${String(parsed.version)}`);
    }
    const cookie = typeof parsed.cookie === "string" ? parsed.cookie.trim() : "";
    if (!cookie) throw new Error("Fleet session file is missing cookie.");
    const data = buildFleetSessionFile({
      cookie,
      supabaseRef: typeof parsed.supabaseRef === "string" ? parsed.supabaseRef : null,
      savedAtIso: typeof parsed.savedAtIso === "string" ? parsed.savedAtIso : undefined,
      refreshedAtIso:
        typeof parsed.refreshedAtIso === "string" ? parsed.refreshedAtIso : null,
    });
    cached = { path: filePath, mtimeMs, data };
    return data;
  } catch {
    cached = null;
    return null;
  }
}

export function saveFleetSessionFile(
  input: FleetSessionFile,
  rootDir = process.cwd(),
): string {
  const filePath = getFleetSessionFileAbsolute(rootDir);
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(input, null, 2)}\n`, "utf8");
  const mtimeMs = statSync(filePath).mtimeMs;
  cached = { path: filePath, mtimeMs, data: input };
  return filePath;
}

export function clearFleetSessionFileCache(): void {
  cached = null;
}
