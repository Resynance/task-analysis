import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { FleetSupabaseConfig } from "@/lib/fleet-supabase-config";
import { loadFleetSupabaseConfigFromHar } from "@/lib/fleet-supabase-config";

/** Fixed Fleet API settings for offboarding review (from browser HAR). Only session cookies change at runtime. */
export type OffboardingFleetApiConfig = {
  restBase: string;
  anonKey: string;
  teamId: string;
  dashboardOrigin: string;
  supabaseRef: string;
  /** Next.js server action id for expert profile task stats (avgCreationTimeSeconds). */
  expertTaskStatsAction?: string;
  /** Next.js server action id for expert basic profile (name, email, join date). */
  expertBasicInfoAction?: string;
  /** URL-encoded router state tree template captured from expert profile page. */
  expertRouterStateTreeTemplate?: string;
  /** Vercel deployment id header captured from expert profile server action. */
  xDeploymentId?: string;
  extractedFrom?: string;
  extractedAtIso?: string;
};

const CONFIG_RELATIVE = "projects/offboarding-review/fleet-api-config.json";

let cached: OffboardingFleetApiConfig | null = null;
let cachedMtimeMs = 0;

export function clearOffboardingFleetApiConfigCache(): void {
  cached = null;
  cachedMtimeMs = 0;
}

export function patchOffboardingFleetApiConfig(
  patch: Partial<
    Pick<
      OffboardingFleetApiConfig,
      "expertTaskStatsAction" | "expertBasicInfoAction" | "expertRouterStateTreeTemplate" | "xDeploymentId"
    >
  >,
): OffboardingFleetApiConfig {
  const file = configAbsolutePath();
  const current = existsSync(file) ? parseConfigFile(readFileSync(file, "utf8")) : cached;
  if (!current) {
    throw new Error(`Missing ${CONFIG_RELATIVE}.`);
  }
  const next: OffboardingFleetApiConfig = {
    ...current,
    ...patch,
    extractedAtIso: new Date().toISOString(),
  };
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  cached = next;
  cachedMtimeMs = statSync(file).mtimeMs;
  return next;
}

function configAbsolutePath(): string {
  return path.join(process.cwd(), ...CONFIG_RELATIVE.split("/"));
}

function headerValue(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string,
): string {
  const target = name.toLowerCase();
  for (const header of headers ?? []) {
    if (header.name?.toLowerCase() === target && header.value) {
      return header.value;
    }
  }
  return "";
}

function extractExpertBasicInfoActionFromHar(harJson: {
  log?: {
    entries?: Array<{
      response?: { content?: { text?: string } };
    }>;
  };
}): string | undefined {
  for (const entry of harJson.log?.entries ?? []) {
    const text = entry.response?.content?.text ?? "";
    const match = text.match(
      /createServerReference\("([0-9a-f]{40})"\)[\s\S]{0,400}getExpertBasicInfo/,
    );
    if (match?.[1]) return match[1];
  }
  return undefined;
}

function extractExpertBasicInfoActionFromPostHar(harJson: {
  log?: {
    entries?: Array<{
      request?: {
        url?: string;
        method?: string;
        postData?: { text?: string };
        headers?: Array<{ name?: string; value?: string }>;
      };
      response?: { content?: { text?: string } };
    }>;
  };
}): string | undefined {
  for (const entry of harJson.log?.entries ?? []) {
    const request = entry.request;
    const url = request?.url ?? "";
    if (request?.method !== "POST") continue;
    if (!url.includes("/dashboard/data/experts/")) continue;
    const responseText = entry.response?.content?.text ?? "";
    if (!responseText.includes("full_name") && !responseText.includes("created_at")) {
      continue;
    }
    const action = headerValue(request.headers, "next-action");
    return action || undefined;
  }
  return undefined;
}

function extractExpertDashboardSettings(harJson: {
  log?: {
    entries?: Array<{
      request?: {
        url?: string;
        method?: string;
        postData?: { text?: string };
        headers?: Array<{ name?: string; value?: string }>;
      };
      response?: { content?: { text?: string } };
    }>;
  };
}): {
  expertTaskStatsAction?: string;
  expertRouterStateTreeTemplate?: string;
  xDeploymentId?: string;
} {
  for (const entry of harJson.log?.entries ?? []) {
    const request = entry.request;
    const url = request?.url ?? "";
    if (request?.method !== "POST") continue;
    if (!url.includes("/dashboard/data/experts/")) continue;
    const responseText = entry.response?.content?.text ?? "";
    if (!responseText.includes("avgCreationTimeSeconds")) continue;
    const postText = request.postData?.text ?? "";
    if (!isExpertTaskStatsPostBody(postText)) continue;

    return {
      expertTaskStatsAction: headerValue(request.headers, "next-action") || undefined,
      expertRouterStateTreeTemplate:
        headerValue(request.headers, "next-router-state-tree") || undefined,
      xDeploymentId: headerValue(request.headers, "x-deployment-id") || undefined,
    };
  }
  return {};
}

function isExpertTaskStatsPostBody(text: string): boolean {
  try {
    const parsed = JSON.parse(text) as unknown;
    return Array.isArray(parsed) && parsed.length >= 2 && parsed[1] === false;
  } catch {
    return false;
  }
}

export function buildExpertRouterStateTree(
  template: string | undefined,
  userId: string,
): string {
  const trimmedTemplate = template?.trim();
  if (!trimmedTemplate) return trimmedTemplate ?? "";

  try {
    const raw = decodeURIComponent(trimmedTemplate);
    const data = JSON.parse(raw) as unknown;

    function replaceExpertId(value: unknown): boolean {
      if (Array.isArray(value)) {
        if (value.length >= 2 && value[0] === "expertId") {
          value[1] = userId;
          return true;
        }
        return value.some((item) => replaceExpertId(item));
      }
      if (value && typeof value === "object") {
        return Object.values(value).some((item) => replaceExpertId(item));
      }
      return false;
    }

    replaceExpertId(data);
    return encodeURIComponent(JSON.stringify(data)).replace(/%28/g, "(").replace(/%29/g, ")");
  } catch {
    return trimmedTemplate;
  }
}

function supabaseRefFromRestBase(restBase: string): string {
  const m = restBase.match(/https:\/\/([^.]+)\.supabase\.co/i);
  return m?.[1] ?? "";
}

function parseConfigFile(raw: string): OffboardingFleetApiConfig {
  const parsed = JSON.parse(raw) as Partial<OffboardingFleetApiConfig>;
  const restBase = parsed.restBase?.trim() ?? "";
  const anonKey = parsed.anonKey?.trim() ?? "";
  const teamId = parsed.teamId?.trim() ?? "";
  const dashboardOrigin =
    parsed.dashboardOrigin?.trim().replace(/\/$/, "") || "https://fleetai.com";
  const supabaseRef =
    parsed.supabaseRef?.trim() || supabaseRefFromRestBase(restBase);

  if (!restBase || !anonKey || !teamId || !supabaseRef) {
    throw new Error(
      `Invalid ${CONFIG_RELATIVE}: requires restBase, anonKey, teamId, and supabaseRef.`,
    );
  }

  return {
    restBase,
    anonKey,
    teamId,
    dashboardOrigin,
    supabaseRef,
    expertTaskStatsAction: parsed.expertTaskStatsAction?.trim() || undefined,
    expertBasicInfoAction: parsed.expertBasicInfoAction?.trim() || undefined,
    expertRouterStateTreeTemplate:
      parsed.expertRouterStateTreeTemplate?.trim() || undefined,
    xDeploymentId: parsed.xDeploymentId?.trim() || undefined,
    extractedFrom: parsed.extractedFrom,
    extractedAtIso: parsed.extractedAtIso,
  };
}

/** Load pinned Fleet/Supabase settings (from HAR extract). Reloads when the config file changes. */
export function loadOffboardingFleetApiConfig(): OffboardingFleetApiConfig {
  const file = configAbsolutePath();
  if (!existsSync(file)) {
    throw new Error(
      `Missing ${CONFIG_RELATIVE}. Run: npm run offboarding:extract-fleet-config -- /path/to/fleet.har`,
    );
  }

  const mtimeMs = statSync(file).mtimeMs;
  if (cached && cachedMtimeMs === mtimeMs) {
    return cached;
  }

  cached = parseConfigFile(readFileSync(file, "utf8"));
  cachedMtimeMs = mtimeMs;
  return cached;
}

export function toFleetSupabaseConfig(
  config: OffboardingFleetApiConfig,
): FleetSupabaseConfig {
  return {
    restBase: config.restBase,
    anonKey: config.anonKey,
    teamId: config.teamId,
    projectId: null,
    projectKey: null,
  };
}

export function offboardingFleetApiConfigPath(): string {
  return configAbsolutePath();
}

/** Regenerate fleet-api-config.json from a Fleet browser HAR capture. */
export function writeOffboardingFleetApiConfigFromHar(harPath: string): OffboardingFleetApiConfig {
  const har = path.resolve(harPath);
  const supabase = loadFleetSupabaseConfigFromHar(har);
  if (!supabase.teamId) {
    throw new Error(
      `HAR ${har} has no team_id=eq.<uuid> on a Supabase request — re-export from the Fleet dashboard.`,
    );
  }

  const rawHar = readFileSync(har, "utf8");
  const harJson = JSON.parse(rawHar) as {
    log?: {
      entries?: Array<{
        request?: {
          url?: string;
          method?: string;
          postData?: { text?: string };
          headers?: Array<{ name?: string; value?: string }>;
        };
        response?: { content?: { text?: string } };
      }>;
    };
  };
  let dashboardOrigin = "https://fleetai.com";
  for (const entry of harJson.log?.entries ?? []) {
    const url = entry.request?.url ?? "";
    if (url.includes("fleetai.com")) {
      dashboardOrigin = new URL(url).origin;
      break;
    }
  }
  const expertSettings = extractExpertDashboardSettings(harJson);
  const expertBasicInfoAction =
    extractExpertBasicInfoActionFromHar(harJson) ??
    extractExpertBasicInfoActionFromPostHar(harJson);
  const previous = existsSync(configAbsolutePath())
    ? parseConfigFile(readFileSync(configAbsolutePath(), "utf8"))
    : null;

  const next: OffboardingFleetApiConfig = {
    restBase: supabase.restBase,
    anonKey: supabase.anonKey,
    teamId: supabase.teamId,
    dashboardOrigin,
    supabaseRef: supabaseRefFromRestBase(supabase.restBase),
    expertTaskStatsAction:
      expertSettings.expertTaskStatsAction ?? previous?.expertTaskStatsAction,
    expertBasicInfoAction: expertBasicInfoAction ?? previous?.expertBasicInfoAction,
    expertRouterStateTreeTemplate:
      expertSettings.expertRouterStateTreeTemplate ??
      previous?.expertRouterStateTreeTemplate,
    xDeploymentId: expertSettings.xDeploymentId ?? previous?.xDeploymentId,
    extractedFrom: path.basename(har),
    extractedAtIso: new Date().toISOString(),
  };

  const outPath = configAbsolutePath();
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  cached = next;
  cachedMtimeMs = statSync(outPath).mtimeMs;
  return next;
}
