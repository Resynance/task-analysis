import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { supabaseRefFromRestBase } from "@/lib/fleet-session-auth";

export type FleetSessionCredentials = {
  supabaseRef: string;
  anonKey: string;
  restBase: string;
};

function parseConfigAnonKey(raw: string): FleetSessionCredentials | null {
  try {
    const parsed = JSON.parse(raw) as {
      restBase?: unknown;
      anonKey?: unknown;
      supabaseRef?: unknown;
    };
    const restBase = typeof parsed.restBase === "string" ? parsed.restBase.trim() : "";
    const anonKey = typeof parsed.anonKey === "string" ? parsed.anonKey.trim() : "";
    const supabaseRef =
      (typeof parsed.supabaseRef === "string" ? parsed.supabaseRef.trim() : "") ||
      supabaseRefFromRestBase(restBase) ||
      "";
    if (!restBase || !anonKey || !supabaseRef) return null;
    return { supabaseRef, anonKey, restBase };
  } catch {
    return null;
  }
}

function loadConfigFile(filePath: string): FleetSessionCredentials | null {
  if (!existsSync(filePath)) return null;
  return parseConfigAnonKey(readFileSync(filePath, "utf8"));
}

/** Resolve Supabase anon key + ref for session refresh (offboarding config, then env). */
export function loadFleetSessionCredentials(
  preferredRef?: string | null,
): FleetSessionCredentials {
  const ref = preferredRef?.trim() || null;
  const candidates = [
    path.join(process.cwd(), "projects/offboarding-review/fleet-api-config.json"),
    path.join(process.cwd(), "projects/senior-review-flags/fleet-api-config.json"),
  ];

  for (const filePath of candidates) {
    const config = loadConfigFile(filePath);
    if (!config) continue;
    if (ref && config.supabaseRef !== ref) continue;
    return config;
  }

  const envRestBase =
    process.env.SUPABASE_REST_BASE?.trim() ||
    process.env.SUPABASE_URL?.trim()?.replace(/\/$/, "") ||
    "";
  const envAnonKey =
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.OPENCLAW_SUPABASE_ANON_KEY?.trim() ||
    "";
  const envRef = ref || supabaseRefFromRestBase(envRestBase);
  if (envRestBase && envAnonKey && envRef) {
    const restBase = envRestBase.endsWith("/rest/v1")
      ? envRestBase
      : `${envRestBase.replace(/\/$/, "")}/rest/v1`;
    return { supabaseRef: envRef, anonKey: envAnonKey, restBase };
  }

  throw new Error(
    "Missing Supabase credentials for Fleet session refresh. Add projects/offboarding-review/fleet-api-config.json or set SUPABASE_REST_BASE + SUPABASE_ANON_KEY.",
  );
}
