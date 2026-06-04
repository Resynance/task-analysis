import {
  buildExpertRouterStateTree,
  loadOffboardingFleetApiConfig,
  patchOffboardingFleetApiConfig,
} from "@/lib/offboarding-fleet-api-config";
import {
  fetchExpertPageBundleText,
  loadExpertPageChunkSources,
} from "@/lib/fleet-expert-task-stats-action";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";

export type FleetExpertBasicInfo = {
  userId: string;
  fullName: string;
  email: string | null;
};

const ACTION_ID_PATTERN = /[0-9a-f]{40}/g;

function stringField(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function alternateDashboardOrigin(origin: string): string | null {
  try {
    const url = new URL(origin);
    if (url.hostname === "fleetai.com") {
      return `${url.protocol}//www.fleetai.com`;
    }
    if (url.hostname === "www.fleetai.com") {
      return `${url.protocol}//fleetai.com`;
    }
  } catch {
    return null;
  }
  return null;
}

function extractJsonObjectsFromRsc(rscText: string): Record<string, unknown>[] {
  const objects: Record<string, unknown>[] = [];
  for (const line of rscText.split("\n")) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const prefix = line.slice(0, colon);
    if (!/^[a-zA-Z0-9]+$/.test(prefix)) continue;
    try {
      const data = JSON.parse(line.slice(colon + 1).trim()) as unknown;
      if (data && typeof data === "object" && !Array.isArray(data)) {
        objects.push(data as Record<string, unknown>);
      }
    } catch {
      /* ignore malformed RSC chunks */
    }
  }
  return objects;
}

function expertRecordFromData(data: Record<string, unknown>): Record<string, unknown> | null {
  const expert = data.expert;
  if (expert && typeof expert === "object" && !Array.isArray(expert)) {
    return expert as Record<string, unknown>;
  }
  const profile = data.profile;
  if (profile && typeof profile === "object" && !Array.isArray(profile)) {
    return profile as Record<string, unknown>;
  }
  if ("created_at" in data && ("user_id" in data || "email" in data || "id" in data)) {
    return data;
  }
  return null;
}

export function parseFleetExpertProfileRow(row: {
  id?: unknown;
  full_name?: unknown;
  email?: unknown;
}): FleetExpertBasicInfo | null {
  const userId = stringField(row.id);
  const fullName = stringField(row.full_name);
  const email = stringField(row.email)?.toLowerCase() ?? null;
  if (!userId) return null;
  if (!fullName && !email) return null;
  return {
    userId: userId.toLowerCase(),
    fullName: fullName ?? email ?? userId,
    email,
  };
}

async function fetchFleetExpertBasicInfoFromSupabase(input: {
  cookie: string;
  userId: string;
}): Promise<FleetExpertBasicInfo | null> {
  const config = loadOffboardingFleetApiConfig();
  let accessToken: string;
  try {
    accessToken = resolveFleetAccessToken({
      cookie: input.cookie,
      supabaseRef: config.supabaseRef,
      cookieOnly: true,
    });
  } catch {
    return null;
  }

  const url =
    `${config.restBase}/profiles?` +
    `select=id,full_name,email&` +
    `id=eq.${encodeURIComponent(input.userId.trim())}`;

  const res = await fetch(url, {
    headers: {
      accept: "application/json",
      apikey: config.anonKey,
      authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!res.ok) return null;

  const rows = (await res.json()) as Array<{
    id?: unknown;
    full_name?: unknown;
    email?: unknown;
  }>;
  const row = rows[0];
  if (!row) return null;

  const parsed = parseFleetExpertProfileRow(row);
  if (!parsed) return null;
  if (parsed.userId !== input.userId.trim().toLowerCase()) return null;
  return parsed;
}

export function parseFleetExpertBasicInfoResponse(
  body: string,
  expectedUserId?: string,
): FleetExpertBasicInfo | null {
  for (const data of extractJsonObjectsFromRsc(body)) {
    const record = expertRecordFromData(data);
    if (!record) continue;

    const userId =
      stringField(record.user_id) ??
      stringField(record.userId) ??
      stringField(record.id);
    const fullName =
      stringField(record.full_name) ??
      stringField(record.fullName) ??
      stringField(record.name);
    const email = stringField(record.email)?.toLowerCase() ?? null;

    if (!userId) continue;
    if (expectedUserId && userId.toLowerCase() !== expectedUserId.toLowerCase()) {
      continue;
    }
    if (!fullName && !email) continue;

    return {
      userId: userId.toLowerCase(),
      fullName: fullName ?? email ?? userId,
      email,
    };
  }
  return null;
}

function prioritizedBasicInfoActionCandidates(chunks: string[]): string[] {
  const prioritized: string[] = [];
  const fallback: string[] = [];

  for (const js of chunks) {
    const ids = [...new Set(js.match(ACTION_ID_PATTERN) ?? [])];
    if (ids.length === 0) continue;

    const nearBasicInfo = [
      ...js.matchAll(
        /createServerReference\("([0-9a-f]{40})"\)[\s\S]{0,500}getExpertBasicInfo/g,
      ),
    ].map((match) => match[1]!);
    if (nearBasicInfo.length > 0 || js.includes("getExpertBasicInfo")) {
      prioritized.push(...nearBasicInfo, ...ids);
    } else {
      fallback.push(...ids);
    }
  }

  return [...new Set([...prioritized, ...fallback])];
}

async function requestExpertBasicInfo(input: {
  cookie: string;
  userId: string;
  teamId: string;
  action: string;
  dashboardOrigin: string;
  routerTreeTemplate?: string;
  xDeploymentId?: string;
}): Promise<{ body: string; status: number }> {
  const userId = input.userId.trim();
  const url = `${input.dashboardOrigin}/dashboard/data/experts/${encodeURIComponent(userId)}`;
  const routerTree = buildExpertRouterStateTree(input.routerTreeTemplate, userId);
  const headers: Record<string, string> = {
    accept: "text/x-component",
    "content-type": "text/plain;charset=UTF-8",
    cookie: input.cookie.trim(),
    "next-action": input.action,
    "next-router-state-tree": routerTree,
    referer: url,
    origin: input.dashboardOrigin,
  };
  const deploymentId = input.xDeploymentId?.trim();
  if (deploymentId) {
    headers["x-deployment-id"] = deploymentId;
  }

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify([userId, input.teamId]),
    cache: "no-store",
  });

  return {
    body: await res.text(),
    status: res.status,
  };
}

async function probeExpertBasicInfoAction(input: {
  cookie: string;
  userId: string;
  teamId: string;
  action: string;
  dashboardOrigin: string;
  routerTreeTemplate?: string;
  xDeploymentId?: string;
}): Promise<boolean> {
  const { body, status } = await requestExpertBasicInfo(input);
  if (status >= 400) return false;
  return parseFleetExpertBasicInfoResponse(body, input.userId) != null;
}

async function discoverExpertBasicInfoAction(input: {
  cookie: string;
  userId: string;
  teamId: string;
  dashboardOrigin: string;
  routerTreeTemplate?: string;
  xDeploymentId?: string;
}): Promise<string | null> {
  const bundle = await fetchExpertPageBundleText({
    cookie: input.cookie,
    userId: input.userId,
    dashboardOrigin: input.dashboardOrigin,
    routerTreeTemplate: input.routerTreeTemplate,
  });
  const chunks = await loadExpertPageChunkSources({
    cookie: input.cookie,
    dashboardOrigin: input.dashboardOrigin,
    chunkPaths: bundle.chunkPaths,
  });
  const candidates = prioritizedBasicInfoActionCandidates(chunks);
  const maxAttempts = Math.min(candidates.length, 40);

  for (let index = 0; index < maxAttempts; index += 1) {
    const action = candidates[index]!;
    const ok = await probeExpertBasicInfoAction({ ...input, action });
    if (ok) return action;
  }

  return null;
}

async function resolveExpertBasicInfoAction(input: {
  cookie: string;
  userId: string;
}): Promise<string> {
  const config = loadOffboardingFleetApiConfig();
  if (config.expertBasicInfoAction) {
    const ok = await probeExpertBasicInfoAction({
      cookie: input.cookie,
      userId: input.userId,
      teamId: config.teamId,
      action: config.expertBasicInfoAction,
      dashboardOrigin: config.dashboardOrigin,
      routerTreeTemplate: config.expertRouterStateTreeTemplate,
      xDeploymentId: config.xDeploymentId,
    });
    if (ok) return config.expertBasicInfoAction;
  }

  for (const dashboardOrigin of [
    config.dashboardOrigin,
    alternateDashboardOrigin(config.dashboardOrigin),
  ]) {
    if (!dashboardOrigin) continue;
    const action = await discoverExpertBasicInfoAction({
      cookie: input.cookie,
      userId: input.userId,
      teamId: config.teamId,
      dashboardOrigin,
      routerTreeTemplate: config.expertRouterStateTreeTemplate,
      xDeploymentId: config.xDeploymentId,
    });
    if (!action) continue;
    if (action !== config.expertBasicInfoAction) {
      patchOffboardingFleetApiConfig({ expertBasicInfoAction: action });
    }
    return action;
  }

  throw new Error(
    "Could not resolve Fleet expert profile action — refresh fleet-api-config from a recent HAR capture.",
  );
}

async function fetchFleetExpertBasicInfoFromServerAction(input: {
  cookie: string;
  userId: string;
}): Promise<FleetExpertBasicInfo> {
  const cookie = input.cookie.trim();
  const userId = input.userId.trim().toLowerCase();
  const config = loadOffboardingFleetApiConfig();
  const action = await resolveExpertBasicInfoAction({ cookie, userId });

  let lastError = "Fleet expert profile request failed.";
  for (const dashboardOrigin of [
    config.dashboardOrigin,
    alternateDashboardOrigin(config.dashboardOrigin),
  ]) {
    if (!dashboardOrigin) continue;

    const { body, status } = await requestExpertBasicInfo({
      cookie,
      userId,
      teamId: config.teamId,
      action,
      dashboardOrigin,
      routerTreeTemplate: config.expertRouterStateTreeTemplate,
      xDeploymentId: config.xDeploymentId,
    });

    const parsed = parseFleetExpertBasicInfoResponse(body, userId);
    if (parsed) return parsed;

    lastError =
      status >= 400
        ? `Fleet expert profile request failed (${status}).`
        : "Fleet expert profile response did not include name or email.";
  }

  throw new Error(lastError);
}

export async function fetchFleetExpertBasicInfo(input: {
  cookie: string;
  userId: string;
}): Promise<FleetExpertBasicInfo> {
  const cookie = input.cookie.trim();
  if (!cookie) {
    throw new Error("Fleet session cookie is required to load expert profile details.");
  }

  const userId = input.userId.trim().toLowerCase();

  const fromSupabase = await fetchFleetExpertBasicInfoFromSupabase({
    cookie,
    userId,
  });
  if (fromSupabase) return fromSupabase;

  try {
    return await fetchFleetExpertBasicInfoFromServerAction({ cookie, userId });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Fleet expert profile request failed.";
    throw new Error(
      `${message} Supabase profiles lookup also failed — check that your cookie is fresh and the user id is valid.`,
    );
  }
}
