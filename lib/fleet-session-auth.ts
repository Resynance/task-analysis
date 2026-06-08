/**
 * Extract and refresh Supabase JWT from Fleet browser session cookies (sb-*-auth-token).
 */

export type SupabaseAuthSession = {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  expires_at?: number;
  token_type?: string;
  user?: unknown;
};

/** Matches @supabase/ssr default cookie chunk size. */
export const SUPABASE_AUTH_COOKIE_CHUNK_SIZE = 3180;

export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length < 2) return null;
  try {
    const json = Buffer.from(parts[1]!, "base64url").toString("utf8");
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function jwtExpired(token: string, skewSeconds = 60): boolean {
  const body = decodeJwtPayload(token);
  const exp = body?.exp;
  if (typeof exp !== "number") return false;
  return Date.now() / 1000 >= exp - skewSeconds;
}

function parseSupabaseSessionValue(raw: string): SupabaseAuthSession | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let sessionJson: string;
  if (trimmed.startsWith("base64-")) {
    try {
      let b64 = trimmed.slice(7);
      b64 += "=".repeat((4 - (b64.length % 4)) % 4);
      sessionJson = Buffer.from(b64, "base64").toString("utf8");
    } catch {
      return null;
    }
  } else if (trimmed.startsWith("{")) {
    sessionJson = trimmed;
  } else if (trimmed.startsWith("eyJ")) {
    return null;
  } else {
    return null;
  }

  try {
    const parsed = JSON.parse(sessionJson) as unknown;
    if (Array.isArray(parsed) && typeof parsed[0] === "string") {
      return { access_token: parsed[0], refresh_token: "" };
    }
    if (
      parsed &&
      typeof parsed === "object" &&
      "access_token" in parsed &&
      typeof (parsed as { access_token: unknown }).access_token === "string" &&
      "refresh_token" in parsed &&
      typeof (parsed as { refresh_token: unknown }).refresh_token === "string"
    ) {
      return parsed as SupabaseAuthSession;
    }
  } catch {
    return null;
  }

  return null;
}

function parseSupabaseSessionJson(raw: string): string | null {
  const session = parseSupabaseSessionValue(raw);
  return session?.access_token ?? null;
}

export function cookiePairs(cookie: string): Map<string, string> {
  const pairs = new Map<string, string>();
  for (const part of cookie.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    pairs.set(name, value);
  }
  return pairs;
}

function sessionForRef(pairs: Map<string, string>, ref: string): SupabaseAuthSession | null {
  const prefix = `sb-${ref}-auth-token.`;
  const chunks: Array<{ index: number; value: string }> = [];

  for (const [key, value] of pairs) {
    if (!key.startsWith(prefix)) continue;
    const suffix = key.slice(prefix.length);
    const index = Number.parseInt(suffix, 10);
    if (!Number.isFinite(index)) continue;
    chunks.push({ index, value });
  }

  if (chunks.length === 0) {
    const single = pairs.get(`sb-${ref}-auth-token`);
    if (!single) return null;
    return parseSupabaseSessionValue(decodeURIComponent(single));
  }

  const joined = chunks
    .sort((a, b) => a.index - b.index)
    .map((c) => c.value)
    .join("");
  return parseSupabaseSessionValue(decodeURIComponent(joined));
}

function accessTokenForRef(pairs: Map<string, string>, ref: string): string | null {
  return sessionForRef(pairs, ref)?.access_token ?? null;
}

export function listSupabaseCookieRefs(pairs: Map<string, string>): string[] {
  const refs = new Set<string>();
  for (const key of pairs.keys()) {
    const m = key.match(/^sb-([a-z0-9]+)-auth-token(?:\.\d+)?$/i);
    if (m?.[1]) refs.add(m[1]);
  }
  return [...refs];
}

export function supabaseRefFromRestBase(restBase: string | null | undefined): string | null {
  if (!restBase) return null;
  const m = restBase.match(/https:\/\/([^.]+)\.supabase\.co/i);
  return m?.[1] ?? null;
}

export function extractSupabaseSessionFromCookie(
  cookie: string,
  options?: { supabaseRef?: string | null },
): { ref: string; session: SupabaseAuthSession } | null {
  if (!cookie.trim()) return null;

  const pairs = cookiePairs(cookie);
  const preferredRef =
    options?.supabaseRef?.trim() ||
    supabaseRefFromRestBase(process.env.SUPABASE_REST_BASE) ||
    null;

  const refsToTry = [
    ...(preferredRef ? [preferredRef] : []),
    ...listSupabaseCookieRefs(pairs),
  ];

  const seen = new Set<string>();
  for (const ref of refsToTry) {
    if (seen.has(ref)) continue;
    seen.add(ref);
    const session = sessionForRef(pairs, ref);
    if (session?.access_token && session.refresh_token) {
      return { ref, session };
    }
  }

  return null;
}

export function accessTokenExpiresAtFromSession(session: SupabaseAuthSession): number | null {
  if (typeof session.expires_at === "number" && Number.isFinite(session.expires_at)) {
    return session.expires_at;
  }
  const payload = decodeJwtPayload(session.access_token);
  const exp = payload?.exp;
  return typeof exp === "number" ? exp : null;
}

export function isAccessTokenExpiredInCookie(
  cookie: string,
  options?: { supabaseRef?: string | null; skewSeconds?: number },
): boolean {
  const parsed = extractSupabaseSessionFromCookie(cookie, options);
  if (!parsed) return true;
  const skewSeconds = options?.skewSeconds ?? 60;
  const expiresAt = accessTokenExpiresAtFromSession(parsed.session);
  if (expiresAt != null && expiresAt - skewSeconds <= Date.now() / 1000) {
    return true;
  }
  return jwtExpired(parsed.session.access_token, skewSeconds);
}

export function encodeSupabaseSessionCookieValue(session: SupabaseAuthSession): string {
  const json = JSON.stringify(session);
  return `base64-${Buffer.from(json, "utf8").toString("base64")}`;
}

export function setSupabaseSessionOnCookiePairs(
  pairs: Map<string, string>,
  ref: string,
  session: SupabaseAuthSession,
): void {
  for (const key of [...pairs.keys()]) {
    if (key === `sb-${ref}-auth-token` || key.startsWith(`sb-${ref}-auth-token.`)) {
      pairs.delete(key);
    }
  }

  const encoded = encodeURIComponent(encodeSupabaseSessionCookieValue(session));
  if (encoded.length <= SUPABASE_AUTH_COOKIE_CHUNK_SIZE) {
    pairs.set(`sb-${ref}-auth-token`, encoded);
    return;
  }

  for (let index = 0; index * SUPABASE_AUTH_COOKIE_CHUNK_SIZE < encoded.length; index += 1) {
    const chunk = encoded.slice(
      index * SUPABASE_AUTH_COOKIE_CHUNK_SIZE,
      (index + 1) * SUPABASE_AUTH_COOKIE_CHUNK_SIZE,
    );
    pairs.set(`sb-${ref}-auth-token.${index}`, chunk);
  }
}

export function cookiePairsToHeader(pairs: Map<string, string>): string {
  return [...pairs.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

export function buildCookieHeaderWithSupabaseSession(
  cookie: string,
  ref: string,
  session: SupabaseAuthSession,
): string {
  const pairs = cookiePairs(cookie);
  setSupabaseSessionOnCookiePairs(pairs, ref, session);
  return cookiePairsToHeader(pairs);
}

export function extractSupabaseAccessTokenFromCookie(
  cookie: string,
  options?: { supabaseRef?: string | null },
): string | null {
  if (!cookie.trim()) return null;

  const pairs = cookiePairs(cookie);
  const preferredRef =
    options?.supabaseRef?.trim() ||
    supabaseRefFromRestBase(process.env.SUPABASE_REST_BASE) ||
    null;

  const refsToTry = [
    ...(preferredRef ? [preferredRef] : []),
    ...listSupabaseCookieRefs(pairs),
  ];

  const seen = new Set<string>();
  for (const ref of refsToTry) {
    if (seen.has(ref)) continue;
    seen.add(ref);
    const token = accessTokenForRef(pairs, ref);
    if (token && !jwtExpired(token)) return token;
  }

  const fromEnv = process.env.SUPABASE_ACCESS_TOKEN?.trim();
  if (fromEnv && !jwtExpired(fromEnv)) return fromEnv;

  return null;
}

export async function refreshSupabaseAuthSession(input: {
  supabaseRef: string;
  anonKey: string;
  refreshToken: string;
  user?: unknown;
}): Promise<SupabaseAuthSession> {
  const url = `https://${input.supabaseRef}.supabase.co/auth/v1/token?grant_type=refresh_token`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      apikey: input.anonKey,
      "content-type": "application/json",
    },
    body: JSON.stringify({ refresh_token: input.refreshToken }),
    cache: "no-store",
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(
      `Supabase session refresh failed (${res.status})${text ? `: ${text.slice(0, 240)}` : ""}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new Error("Supabase session refresh returned invalid JSON.");
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    typeof (parsed as { access_token?: unknown }).access_token !== "string" ||
    typeof (parsed as { refresh_token?: unknown }).refresh_token !== "string"
  ) {
    throw new Error("Supabase session refresh returned an unexpected payload.");
  }

  const session = parsed as SupabaseAuthSession;
  if (session.user == null && input.user != null) {
    session.user = input.user;
  }
  if (typeof session.expires_in === "number" && session.expires_at == null) {
    session.expires_at = Math.floor(Date.now() / 1000) + session.expires_in;
  }
  return session;
}

export function resolveFleetAccessToken(options: {
  cookie?: string;
  accessToken?: string;
  supabaseRef?: string | null;
  /** When true, only the provided cookie is used (no env fallbacks). */
  cookieOnly?: boolean;
}): string {
  const direct = options.accessToken?.trim();
  if (direct) {
    if (jwtExpired(direct)) {
      throw new Error("SUPABASE_ACCESS_TOKEN is expired — refresh your Fleet session.");
    }
    return direct;
  }

  const cookie = options.cookieOnly
    ? (options.cookie?.trim() ?? "")
    : (options.cookie?.trim() ?? process.env.FLEETAI_COOKIE?.trim() ?? "");
  const supabaseRef = options.cookieOnly
    ? (options.supabaseRef ?? null)
    : (options.supabaseRef ??
      supabaseRefFromRestBase(process.env.SUPABASE_REST_BASE) ??
      null);
  const fromCookie = extractSupabaseAccessTokenFromCookie(cookie, { supabaseRef });
  if (fromCookie) return fromCookie;

  if (options.cookieOnly) {
    throw new Error(
      "Session cookie is missing or expired — paste a fresh fleetai.com Cookie header from DevTools.",
    );
  }

  const fromEnv = process.env.SUPABASE_ACCESS_TOKEN?.trim();
  if (fromEnv && !jwtExpired(fromEnv)) return fromEnv;

  throw new Error(
    "Set FLEETAI_COOKIE (fleetai.com session) or SUPABASE_ACCESS_TOKEN with a valid JWT.",
  );
}
