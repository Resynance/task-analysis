import {
  accessTokenExpiresAtFromSession,
  buildCookieHeaderWithSupabaseSession,
  extractSupabaseAccessTokenFromCookie,
  extractSupabaseSessionFromCookie,
  isAccessTokenExpiredInCookie,
  refreshSupabaseAuthSession,
  resolveFleetAccessToken,
} from "@/lib/fleet-session-auth";
import { loadFleetSessionCredentials } from "@/lib/fleet-session-credentials";
import {
  buildFleetSessionFile,
  getFleetSessionFileAbsolute,
  loadFleetSessionFile,
  saveFleetSessionFile,
  type FleetSessionFile,
} from "@/lib/fleet-session-store";

export type FleetSessionStatus = {
  filePath: string;
  fileExists: boolean;
  supabaseRef: string | null;
  savedAtIso: string | null;
  refreshedAtIso: string | null;
  accessTokenExpiresAt: number | null;
  accessTokenExpired: boolean;
  hasRefreshToken: boolean;
};

const DEFAULT_REFRESH_SKEW_SECONDS = 300;

export function getFleetSessionStatus(rootDir = process.cwd()): FleetSessionStatus {
  const filePath = getFleetSessionFileAbsolute(rootDir);
  const stored = loadFleetSessionFile(rootDir);

  if (!stored) {
    return {
      filePath,
      fileExists: false,
      supabaseRef: null,
      savedAtIso: null,
      refreshedAtIso: null,
      accessTokenExpiresAt: null,
      accessTokenExpired: true,
      hasRefreshToken: false,
    };
  }

  const parsed = extractSupabaseSessionFromCookie(stored.cookie, {
    supabaseRef: stored.supabaseRef,
  });

  return {
    filePath,
    fileExists: true,
    supabaseRef: stored.supabaseRef,
    savedAtIso: stored.savedAtIso,
    refreshedAtIso: stored.refreshedAtIso,
    accessTokenExpiresAt: stored.accessTokenExpiresAt,
    accessTokenExpired: isAccessTokenExpiredInCookie(stored.cookie, {
      supabaseRef: stored.supabaseRef,
    }),
    hasRefreshToken: Boolean(parsed?.session.refresh_token),
  };
}

export function saveFleetSession(
  cookie: string,
  options?: { supabaseRef?: string | null; rootDir?: string },
): FleetSessionFile {
  const trimmed = cookie.trim();
  if (!trimmed) {
    throw new Error("Cannot save an empty Fleet session cookie.");
  }
  const parsed = extractSupabaseSessionFromCookie(trimmed, {
    supabaseRef: options?.supabaseRef,
  });
  if (!parsed?.session.refresh_token) {
    throw new Error(
      "Cookie is missing a Supabase refresh_token (sb-*-auth-token). Paste the full Cookie header from fleetai.com while logged in.",
    );
  }

  const file = buildFleetSessionFile({
    cookie: trimmed,
    supabaseRef: options?.supabaseRef ?? parsed.ref,
    refreshedAtIso: null,
  });
  saveFleetSessionFile(file, options?.rootDir);
  return file;
}

export async function refreshFleetSession(options?: {
  rootDir?: string;
  supabaseRef?: string | null;
  skewSeconds?: number;
}): Promise<FleetSessionFile> {
  const stored = loadFleetSessionFile(options?.rootDir);
  if (!stored) {
    throw new Error(
      "No stored Fleet session. Run: npm run fleet:login (or npm run fleet:session -- save --cookie-file PATH)",
    );
  }

  const parsed = extractSupabaseSessionFromCookie(stored.cookie, {
    supabaseRef: options?.supabaseRef ?? stored.supabaseRef,
  });
  if (!parsed) {
    throw new Error("Stored Fleet session cookie is missing sb-*-auth-token data.");
  }

  const skewSeconds = options?.skewSeconds ?? DEFAULT_REFRESH_SKEW_SECONDS;
  const expiresAt = accessTokenExpiresAtFromSession(parsed.session);
  const needsRefresh =
    isAccessTokenExpiredInCookie(stored.cookie, {
      supabaseRef: parsed.ref,
      skewSeconds,
    }) ||
    (expiresAt != null && expiresAt - skewSeconds <= Date.now() / 1000);

  if (!needsRefresh) {
    return stored;
  }

  const credentials = loadFleetSessionCredentials(parsed.ref);
  const refreshed = await refreshSupabaseAuthSession({
    supabaseRef: credentials.supabaseRef,
    anonKey: credentials.anonKey,
    refreshToken: parsed.session.refresh_token,
    user: parsed.session.user,
  });

  const cookie = buildCookieHeaderWithSupabaseSession(stored.cookie, parsed.ref, refreshed);
  const file = buildFleetSessionFile({
    cookie,
    supabaseRef: parsed.ref,
    savedAtIso: stored.savedAtIso,
    refreshedAtIso: new Date().toISOString(),
  });
  saveFleetSessionFile(file, options?.rootDir);
  return file;
}

export async function getFleetCookie(options?: {
  rootDir?: string;
  cookie?: string | null;
  cookieFile?: string | null;
  supabaseRef?: string | null;
  refresh?: boolean;
  skewSeconds?: number;
}): Promise<string> {
  const explicit = options?.cookie?.trim();
  if (explicit) {
    if (options?.refresh !== false && isAccessTokenExpiredInCookie(explicit, {
      supabaseRef: options?.supabaseRef,
      skewSeconds: options?.skewSeconds,
    })) {
      saveFleetSession(explicit, {
        supabaseRef: options?.supabaseRef,
        rootDir: options?.rootDir,
      });
      const refreshed = await refreshFleetSession({
        rootDir: options?.rootDir,
        supabaseRef: options?.supabaseRef,
        skewSeconds: options?.skewSeconds,
      });
      return refreshed.cookie;
    }
    return explicit;
  }

  if (options?.cookieFile) {
    const { readFileSync } = await import("node:fs");
    const fromFile = readFileSync(options.cookieFile, "utf8").trim();
    return getFleetCookie({
      ...options,
      cookie: fromFile,
      cookieFile: null,
    });
  }

  const envCookie = process.env.FLEETAI_COOKIE?.trim();
  if (envCookie) {
    return getFleetCookie({
      ...options,
      cookie: envCookie,
    });
  }

  const stored = loadFleetSessionFile(options?.rootDir);
  if (!stored) {
    throw new Error(
      "No Fleet session available. Run: npm run fleet:login (or npm run fleet:session -- save --cookie \"…\")",
    );
  }

  if (options?.refresh === false) {
    return stored.cookie;
  }

  const refreshed = await refreshFleetSession({
    rootDir: options?.rootDir,
    supabaseRef: options?.supabaseRef ?? stored.supabaseRef,
    skewSeconds: options?.skewSeconds,
  });
  return refreshed.cookie;
}

export async function getFleetAccessToken(options?: {
  rootDir?: string;
  cookie?: string | null;
  cookieFile?: string | null;
  supabaseRef?: string | null;
  refresh?: boolean;
}): Promise<string> {
  const cookie = await getFleetCookie(options);
  const token = extractSupabaseAccessTokenFromCookie(cookie, {
    supabaseRef: options?.supabaseRef,
  });
  if (token) return token;

  throw new Error("Fleet session cookie did not contain a valid Supabase access token.");
}

export async function resolveFleetCookieForTooling(options?: {
  cookie?: string | null;
  cookieFile?: string | null;
  supabaseRef?: string | null;
}): Promise<string> {
  return getFleetCookie({
    cookie: options?.cookie,
    cookieFile: options?.cookieFile,
    supabaseRef: options?.supabaseRef,
    refresh: true,
  });
}

/** Sync JWT resolution for callers that already hold a fresh cookie string. */
export function resolveFleetAccessTokenFromCookie(
  cookie: string,
  supabaseRef?: string | null,
): string {
  return resolveFleetAccessToken({
    cookie,
    supabaseRef,
    cookieOnly: true,
  });
}
