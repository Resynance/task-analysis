import { loadOffboardingFleetApiConfig } from "@/lib/offboarding-fleet-api-config";
import {
  parseFleetExpertProfileRow,
  type FleetExpertBasicInfo,
} from "@/lib/fleet-expert-basic-info";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";

export type FleetProfileLookupMatch = FleetExpertBasicInfo;

const PROFILE_SELECT = "id,full_name,email";
const TEAM_MEMBER_SELECT = "profile_id";
const PROFILE_BATCH_SIZE = 50;

function chunkValues<T>(values: T[], size: number): T[][] {
  if (values.length === 0) return [];
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }
  return chunks;
}

/** Strip characters PostgREST/ilike filters treat specially (matches Fleet dashboard). */
export function sanitizeFleetProfileSearchTerm(query: string): string {
  return query.trim().replace(/[%(),._"'\\]/g, "");
}

function buildSupabaseHeaders(input: {
  anonKey: string;
  accessToken: string;
}): Record<string, string> {
  return {
    accept: "application/json",
    apikey: input.anonKey,
    authorization: `Bearer ${input.accessToken}`,
  };
}

async function supabaseGet<T>(url: string, headers: Record<string, string>): Promise<T> {
  const res = await fetch(url, { headers, cache: "no-store" });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Fleet Supabase request failed (${res.status})${body ? `: ${body.slice(0, 200)}` : ""}`,
    );
  }
  return (await res.json()) as T;
}

async function resolveFleetSupabaseAccess(input: {
  cookie: string;
}): Promise<{ config: ReturnType<typeof loadOffboardingFleetApiConfig>; accessToken: string }> {
  const config = loadOffboardingFleetApiConfig();
  const accessToken = resolveFleetAccessToken({
    cookie: input.cookie.trim(),
    supabaseRef: config.supabaseRef,
    cookieOnly: true,
  });
  return { config, accessToken };
}

async function fetchActiveTeamProfileIds(input: {
  cookie: string;
}): Promise<string[]> {
  const { config, accessToken } = await resolveFleetSupabaseAccess(input);
  const url =
    `${config.restBase}/team_member?` +
    `select=${TEAM_MEMBER_SELECT}&` +
    `team_id=eq.${encodeURIComponent(config.teamId)}&` +
    `status=eq.ACTIVE`;

  const rows = await supabaseGet<Array<{ profile_id?: unknown }>>(url, buildSupabaseHeaders({
    anonKey: config.anonKey,
    accessToken,
  }));

  return [
    ...new Set(
      rows
        .map((row) =>
          typeof row.profile_id === "string" ? row.profile_id.trim().toLowerCase() : "",
        )
        .filter(Boolean),
    ),
  ];
}

function profilesUrl(input: {
  restBase: string;
  profileIds: string[];
  searchTerm?: string;
}): string {
  const inList = input.profileIds.map((id) => encodeURIComponent(id)).join(",");
  let url =
    `${input.restBase}/profiles?` +
    `select=${PROFILE_SELECT}&` +
    `id=in.(${inList})`;
  const searchTerm = input.searchTerm?.trim();
  if (searchTerm) {
    const encodedTerm = encodeURIComponent(`%${searchTerm}%`);
    url += `&or=(full_name.ilike.${encodedTerm},email.ilike.${encodedTerm})`;
  }
  return url;
}

function rankProfileMatches(
  query: string,
  profiles: FleetProfileLookupMatch[],
): FleetProfileLookupMatch[] {
  const q = query.trim().toLowerCase();
  function score(profile: FleetProfileLookupMatch): number {
    const email = profile.email?.toLowerCase() ?? "";
    const name = profile.fullName.toLowerCase();
    const id = profile.userId.toLowerCase();
    if (email === q || name === q || id === q) return 100;
    if (email.startsWith(q) || name.startsWith(q)) return 85;
    if (email.includes(q) || name.includes(q) || id.includes(q)) return 60;
    return 40;
  }

  return [...profiles].sort(
    (a, b) =>
      score(b) - score(a) ||
      a.fullName.localeCompare(b.fullName) ||
      a.userId.localeCompare(b.userId),
  );
}

/** Batch-resolve Fleet profile ids to name/email via Supabase (same API the team dashboard uses). */
export async function fetchFleetProfilesByIds(input: {
  cookie: string;
  userIds: string[];
}): Promise<FleetProfileLookupMatch[]> {
  const cookie = input.cookie.trim();
  if (!cookie) {
    throw new Error("Fleet session cookie is required to resolve Fleet profiles.");
  }

  const uniqueIds = [
    ...new Set(
      input.userIds
        .map((id) => id.trim().toLowerCase())
        .filter((id) => id.length > 0),
    ),
  ];
  if (uniqueIds.length === 0) return [];

  const { config, accessToken } = await resolveFleetSupabaseAccess({ cookie });
  const headers = buildSupabaseHeaders({
    anonKey: config.anonKey,
    accessToken,
  });
  const matches: FleetProfileLookupMatch[] = [];

  for (const chunk of chunkValues(uniqueIds, PROFILE_BATCH_SIZE)) {
    const url = profilesUrl({
      restBase: config.restBase,
      profileIds: chunk,
    });
    const rows = await supabaseGet<Array<{ id?: unknown; full_name?: unknown; email?: unknown }>>(
      url,
      headers,
    );
    for (const row of rows) {
      const parsed = parseFleetExpertProfileRow(row);
      if (parsed) matches.push(parsed);
    }
  }

  return matches;
}

/**
 * Search active team members by name or email (Fleet team dashboard mention/search pattern).
 * Loads team_member profile ids, then filters profiles with ilike on full_name/email.
 */
export async function searchFleetTeamProfiles(input: {
  cookie: string;
  query: string;
  limit?: number;
}): Promise<FleetProfileLookupMatch[]> {
  const cookie = input.cookie.trim();
  if (!cookie) {
    throw new Error("Fleet session cookie is required to search Fleet profiles.");
  }

  const searchTerm = sanitizeFleetProfileSearchTerm(input.query);
  if (searchTerm.length < 2) return [];

  const profileIds = await fetchActiveTeamProfileIds({ cookie });
  if (profileIds.length === 0) return [];

  const { config, accessToken } = await resolveFleetSupabaseAccess({ cookie });
  const headers = buildSupabaseHeaders({
    anonKey: config.anonKey,
    accessToken,
  });
  const matches: FleetProfileLookupMatch[] = [];
  const seen = new Set<string>();

  for (const chunk of chunkValues(profileIds, PROFILE_BATCH_SIZE)) {
    const url = profilesUrl({
      restBase: config.restBase,
      profileIds: chunk,
      searchTerm,
    });
    const rows = await supabaseGet<Array<{ id?: unknown; full_name?: unknown; email?: unknown }>>(
      url,
      headers,
    );
    for (const row of rows) {
      const parsed = parseFleetExpertProfileRow(row);
      if (!parsed || seen.has(parsed.userId)) continue;
      seen.add(parsed.userId);
      matches.push(parsed);
    }
  }

  const limit = input.limit ?? 15;
  return rankProfileMatches(input.query, matches).slice(0, limit);
}
