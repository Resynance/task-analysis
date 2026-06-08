import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  encodeSupabaseSessionCookieValue,
  extractSupabaseSessionFromCookie,
} from "@/lib/fleet-session-auth";
import {
  clearFleetSessionFileCache,
  loadFleetSessionFile,
} from "@/lib/fleet-session-store";
import {
  getFleetCookie,
  getFleetSessionStatus,
  refreshFleetSession,
  saveFleetSession,
} from "@/lib/fleet-session-manager";

function sessionCookie(accessToken = "access-token"): string {
  const value = encodeURIComponent(
    encodeSupabaseSessionCookieValue({
      access_token: accessToken,
      refresh_token: "refresh-token",
      expires_at: Math.floor(Date.now() / 1000) - 120,
      token_type: "bearer",
    }),
  );
  return `sb-testref-auth-token=${value}; current-team-id=team-1`;
}

describe("fleet-session-manager", () => {
  let rootDir = "";

  beforeEach(() => {
    rootDir = mkdtempSync(path.join(tmpdir(), "fleet-session-"));
    process.env.FLEET_SESSION_PATH = path.join(rootDir, ".fleet-session.json");
    clearFleetSessionFileCache();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          access_token: "fresh-access",
          refresh_token: "fresh-refresh",
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        }),
      ),
    );
    vi.mock("@/lib/fleet-session-credentials", () => ({
      loadFleetSessionCredentials: () => ({
        supabaseRef: "testref",
        anonKey: "anon-key",
        restBase: "https://testref.supabase.co/rest/v1",
      }),
    }));
  });

  afterEach(() => {
    delete process.env.FLEET_SESSION_PATH;
    clearFleetSessionFileCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (rootDir && existsSync(rootDir)) rmSync(rootDir, { recursive: true, force: true });
  });

  it("saves and loads a session file", () => {
    saveFleetSession(sessionCookie(), { rootDir, supabaseRef: "testref" });
    const loaded = loadFleetSessionFile(rootDir);
    expect(loaded?.supabaseRef).toBe("testref");
    expect(loaded?.cookie).toContain("current-team-id=team-1");
  });

  it("refreshes an expired stored session", async () => {
    saveFleetSession(sessionCookie(), { rootDir, supabaseRef: "testref" });
    const refreshed = await refreshFleetSession({ rootDir, supabaseRef: "testref" });
    expect(refreshed.cookie).toContain("sb-testref-auth-token=");
    expect(refreshed.refreshedAtIso).toBeTruthy();
    const parsed = extractSupabaseSessionFromCookie(refreshed.cookie, {
      supabaseRef: "testref",
    });
    expect(parsed?.session.access_token).toBe("fresh-access");
    expect(parsed?.session.refresh_token).toBe("fresh-refresh");
  });

  it("getFleetCookie uses stored session when env cookie is absent", async () => {
    saveFleetSession(sessionCookie(), { rootDir, supabaseRef: "testref" });
    const cookie = await getFleetCookie({ rootDir, supabaseRef: "testref" });
    const parsed = extractSupabaseSessionFromCookie(cookie, { supabaseRef: "testref" });
    expect(parsed?.session.access_token).toBe("fresh-access");
  });

  it("reports session status", () => {
    saveFleetSession(sessionCookie("live-access"), {
      rootDir,
      supabaseRef: "testref",
    });
    const status = getFleetSessionStatus(rootDir);
    expect(status.fileExists).toBe(true);
    expect(status.supabaseRef).toBe("testref");
    expect(status.hasRefreshToken).toBe(true);
  });
});
