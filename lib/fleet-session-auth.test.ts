import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

import {
  buildCookieHeaderWithSupabaseSession,
  cookiePairs,
  encodeSupabaseSessionCookieValue,
  extractSupabaseSessionFromCookie,
  jwtExpired,
  listSupabaseCookieRefs,
  refreshSupabaseAuthSession,
} from "@/lib/fleet-session-auth";

function makeSession(overrides?: Partial<{
  access_token: string;
  refresh_token: string;
  expires_at: number;
}>): {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  token_type: string;
} {
  return {
    access_token: overrides?.access_token ?? "access-token",
    refresh_token: overrides?.refresh_token ?? "refresh-token",
    expires_at: overrides?.expires_at ?? Math.floor(Date.now() / 1000) + 3600,
    token_type: "bearer",
  };
}

function encodeSession(session: ReturnType<typeof makeSession>): string {
  return encodeURIComponent(encodeSupabaseSessionCookieValue(session));
}

describe("fleet-session-auth", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("round-trips a Supabase session through cookie header rebuild", () => {
    const session = makeSession();
    const encoded = encodeSession(session);
    const cookie = `sb-testref-auth-token=${encoded}; current-team-id=abc`;
    const parsed = extractSupabaseSessionFromCookie(cookie, { supabaseRef: "testref" });
    expect(parsed?.ref).toBe("testref");
    expect(parsed?.session.refresh_token).toBe("refresh-token");

    const rebuilt = buildCookieHeaderWithSupabaseSession(cookie, "testref", {
      ...session,
      access_token: "new-access",
    });
    const reparsed = extractSupabaseSessionFromCookie(rebuilt, { supabaseRef: "testref" });
    expect(reparsed?.session.access_token).toBe("new-access");
    expect(reparsed?.session.refresh_token).toBe("refresh-token");
    expect(rebuilt).toContain("current-team-id=abc");
  });

  it("chunks large session cookies", () => {
    const session = makeSession({
      access_token: "a".repeat(5000),
      refresh_token: "refresh-token",
    });
    const cookie = buildCookieHeaderWithSupabaseSession("", "bigref", session);
    const refs = listSupabaseCookieRefs(cookiePairs(cookie));
    expect(refs).toEqual(["bigref"]);
    expect(cookie).toContain("sb-bigref-auth-token.0=");
    const parsed = extractSupabaseSessionFromCookie(cookie, { supabaseRef: "bigref" });
    expect(parsed?.session.access_token).toBe("a".repeat(5000));
  });

  it("refreshSupabaseAuthSession calls Supabase token endpoint", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        access_token: "fresh-access",
        refresh_token: "fresh-refresh",
        expires_in: 3600,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const session = await refreshSupabaseAuthSession({
      supabaseRef: "testref",
      anonKey: "anon-key",
      refreshToken: "old-refresh",
      user: { id: "user-1" },
    });

    expect(session.access_token).toBe("fresh-access");
    expect(session.refresh_token).toBe("fresh-refresh");
    expect(session.user).toEqual({ id: "user-1" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://testref.supabase.co/auth/v1/token?grant_type=refresh_token",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("jwtExpired respects skew", () => {
    const payload = Buffer.from(
      JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 30 }),
    ).toString("base64url");
    const token = `header.${payload}.sig`;
    expect(jwtExpired(token, 60)).toBe(true);
    expect(jwtExpired(token, 10)).toBe(false);
  });
});
