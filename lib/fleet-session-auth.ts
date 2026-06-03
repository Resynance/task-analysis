/**
 * Extract Supabase JWT from Fleet browser session cookie (sb-*-auth-token).
 */

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length < 2) return null;
  try {
    const json = Buffer.from(parts[1]!, "base64url").toString("utf8");
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function jwtExpired(token: string, skewSeconds = 60): boolean {
  const body = decodeJwtPayload(token);
  const exp = body?.exp;
  if (typeof exp !== "number") return false;
  return Date.now() / 1000 >= exp - skewSeconds;
}

function parseSupabaseSessionJson(raw: string): string | null {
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
  } else {
    return trimmed.startsWith("eyJ") ? trimmed : null;
  }

  try {
    const parsed = JSON.parse(sessionJson) as unknown;
    if (Array.isArray(parsed) && typeof parsed[0] === "string") {
      return parsed[0];
    }
    if (
      parsed &&
      typeof parsed === "object" &&
      "access_token" in parsed &&
      typeof (parsed as { access_token: unknown }).access_token === "string"
    ) {
      return (parsed as { access_token: string }).access_token;
    }
  } catch {
    return null;
  }

  return null;
}

function cookiePairs(cookie: string): Map<string, string> {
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

function accessTokenForRef(pairs: Map<string, string>, ref: string): string | null {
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
    return parseSupabaseSessionJson(decodeURIComponent(single));
  }

  const joined = chunks
    .sort((a, b) => a.index - b.index)
    .map((c) => c.value)
    .join("");
  return parseSupabaseSessionJson(decodeURIComponent(joined));
}

function listSupabaseCookieRefs(pairs: Map<string, string>): string[] {
  const refs = new Set<string>();
  for (const key of pairs.keys()) {
    const m = key.match(/^sb-([a-z0-9]+)-auth-token(?:\.\d+)?$/i);
    if (m?.[1]) refs.add(m[1]);
  }
  return [...refs];
}

function supabaseRefFromRestBase(restBase: string | null | undefined): string | null {
  if (!restBase) return null;
  const m = restBase.match(/https:\/\/([^.]+)\.supabase\.co/i);
  return m?.[1] ?? null;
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
