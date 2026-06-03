import { readFileSync } from "node:fs";

export type FleetSupabaseConfig = {
  restBase: string;
  anonKey: string;
  teamId: string | null;
  projectId: string | null;
  projectKey: string | null;
};

function headersFromHarEntry(entry: HarEntry): Record<string, string> {
  const out: Record<string, string> = {};
  for (const h of entry.request?.headers ?? []) {
    if (h.name && h.value != null) {
      out[h.name.toLowerCase()] = h.value;
    }
  }
  return out;
}

type HarEntry = {
  request?: {
    url?: string;
    headers?: Array<{ name?: string; value?: string }>;
  };
};

function parseTeamIdFromUrl(url: string): string | null {
  const m = url.match(/team_id=eq\.([0-9a-f-]+)/i);
  return m?.[1] ?? null;
}

function parseProjectIdFromUrl(url: string): string | null {
  const m =
    url.match(/project_id=eq\.([0-9a-f-]+)/i) ??
    url.match(/proj\.project_id=eq\.([0-9a-f-]+)/i);
  return m?.[1] ?? null;
}

function parseProjectKeyFromUrl(url: string): string | null {
  const m = url.match(/project_key=eq\.([^&]+)/i);
  if (!m?.[1]) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

/** Load Supabase REST base URL, anon key, and optional team/project hints from a Fleet HAR. */
export function loadFleetSupabaseConfigFromHar(harPath: string): FleetSupabaseConfig {
  const raw = readFileSync(harPath, "utf8");
  const har = JSON.parse(raw) as { log?: { entries?: HarEntry[] } };
  const entries = har.log?.entries ?? [];

  let restBase = "";
  let anonKey = "";
  let teamId: string | null = null;
  let projectId: string | null = null;
  let projectKey: string | null = null;

  for (const entry of entries) {
    const url = entry.request?.url ?? "";
    if (!url.includes(".supabase.co/rest/v1/")) continue;

    if (!restBase) {
      const parsed = new URL(url);
      restBase = `${parsed.protocol}//${parsed.host}/rest/v1`;
      const headers = headersFromHarEntry(entry);
      if (headers.apikey) anonKey = headers.apikey;
    }

    teamId ??= parseTeamIdFromUrl(url);
    projectId ??= parseProjectIdFromUrl(url);
    projectKey ??= parseProjectKeyFromUrl(url);
  }

  if (!restBase || !anonKey) {
    throw new Error(
      `Could not find Supabase REST URL and apikey in HAR: ${harPath}`,
    );
  }

  return { restBase, anonKey, teamId, projectId, projectKey };
}
