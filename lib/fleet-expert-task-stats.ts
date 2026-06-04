import {
  buildExpertRouterStateTree,
  loadOffboardingFleetApiConfig,
} from "@/lib/offboarding-fleet-api-config";
import { discoverExpertTaskStatsAction } from "@/lib/fleet-expert-task-stats-action";
import { fetchFleetExpertTaskStatsFromSupabase } from "@/lib/fleet-expert-task-stats-supabase";

import type { FleetExpertFirstDraftAhtBucket } from "@/lib/fleet-expert-first-draft-aht";

export type FleetExpertTaskStats = {
  totalSubmissions: number | null;
  tasksCompleted: number | null;
  acceptanceRate: number | null;
  tasksNeedingReview: number | null;
  avgCreationTimeSeconds: number | null;
  /** First-draft (v1) average handle time grouped by project/env. */
  firstDraftAhtByEnvironment?: FleetExpertFirstDraftAhtBucket[];
};

export type FleetExpertQaStats = {
  reviewsCompleted: number | null;
  qaAccepted: number | null;
  qaRejected: number | null;
  avgQaTimeSeconds: number | null;
};

function numberField(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function statsFromRecord(record: Record<string, unknown>): FleetExpertTaskStats {
  return {
    totalSubmissions: numberField(record.totalSubmissions),
    tasksCompleted: numberField(record.tasksCompleted),
    acceptanceRate: numberField(record.acceptanceRate),
    tasksNeedingReview: numberField(record.tasksNeedingReview),
    avgCreationTimeSeconds: numberField(record.avgCreationTimeSeconds),
  };
}

function findStatsRecord(value: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > 10 || value == null) return null;
  if (typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if ("avgCreationTimeSeconds" in record) return record;
    for (const nested of Object.values(record)) {
      const found = findStatsRecord(nested, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findStatsRecord(item, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function parseJsonChunk(text: string): unknown | null {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export function parseFleetExpertTaskStatsResponse(body: string): FleetExpertTaskStats | null {
  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    const colon = trimmed.indexOf(":");
    if (colon <= 0) continue;
    const parsed = parseJsonChunk(trimmed.slice(colon + 1));
    const record = findStatsRecord(parsed);
    if (record) return statsFromRecord(record);
  }

  const regexMatch = body.match(
    /"avgCreationTimeSeconds"\s*:\s*([\d.]+)[\s\S]{0,1200}?"totalSubmissions"\s*:\s*([\d.]+)/,
  );
  if (regexMatch) {
    return {
      totalSubmissions: numberField(Number(regexMatch[2])),
      tasksCompleted: null,
      acceptanceRate: null,
      tasksNeedingReview: null,
      avgCreationTimeSeconds: numberField(Number(regexMatch[1])),
    };
  }

  const looseMatch = body.match(/"avgCreationTimeSeconds"\s*:\s*([\d.]+)/);
  if (looseMatch) {
    return {
      totalSubmissions: null,
      tasksCompleted: null,
      acceptanceRate: null,
      tasksNeedingReview: null,
      avgCreationTimeSeconds: numberField(Number(looseMatch[1])),
    };
  }

  return null;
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

function isStaleServerActionError(status: number, body: string): boolean {
  if (status === 404) return true;
  return /server action not found/i.test(body);
}

async function requestFleetExpertTaskStats(input: {
  cookie: string;
  userId: string;
  dashboardOrigin: string;
  action: string;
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
    body: JSON.stringify([userId, false]),
    cache: "no-store",
  });

  return {
    body: await res.text(),
    status: res.status,
  };
}

async function fetchFleetExpertTaskStatsWithAction(input: {
  cookie: string;
  userId: string;
  action: string;
}): Promise<FleetExpertTaskStats> {
  const config = loadOffboardingFleetApiConfig();
  const requestInput = {
    cookie: input.cookie,
    userId: input.userId,
    action: input.action,
    routerTreeTemplate: config.expertRouterStateTreeTemplate,
    xDeploymentId: config.xDeploymentId,
  };

  let lastError = "Fleet expert stats request failed.";
  for (const dashboardOrigin of [
    config.dashboardOrigin,
    alternateDashboardOrigin(config.dashboardOrigin),
  ]) {
    if (!dashboardOrigin) continue;

    const { body, status } = await requestFleetExpertTaskStats({
      ...requestInput,
      dashboardOrigin,
    });

    if (status >= 400) {
      lastError = `Fleet expert stats request failed (${status})${
        body ? `: ${body.slice(0, 200)}` : ""
      }`;
      if (isStaleServerActionError(status, body)) {
        break;
      }
      continue;
    }

    const stats = parseFleetExpertTaskStatsResponse(body);
    if (stats?.avgCreationTimeSeconds != null) return stats;

    lastError =
      body.trim() === "{}"
        ? "Fleet expert stats returned an empty response (session may be expired)."
        : "Fleet expert stats response did not include avgCreationTimeSeconds.";
  }

  throw new Error(lastError);
}

export async function fetchFleetExpertTaskStats(input: {
  cookie: string;
  userId: string;
}): Promise<FleetExpertTaskStats> {
  const config = loadOffboardingFleetApiConfig();
  const errors: string[] = [];
  const triedActions = new Set<string>();

  async function tryAction(action: string): Promise<FleetExpertTaskStats | null> {
    const trimmed = action.trim();
    if (!trimmed || triedActions.has(trimmed)) return null;
    triedActions.add(trimmed);
    try {
      return await fetchFleetExpertTaskStatsWithAction({
        cookie: input.cookie,
        userId: input.userId,
        action: trimmed,
      });
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  const configuredAction = config.expertTaskStatsAction?.trim();
  if (configuredAction) {
    const stats = await tryAction(configuredAction);
    if (stats) return stats;
  }

  try {
    const discoveredAction = await discoverExpertTaskStatsAction(input);
    if (discoveredAction) {
      const stats = await tryAction(discoveredAction);
      if (stats) return stats;
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }

  try {
    return await fetchFleetExpertTaskStatsFromSupabase(input);
  } catch (error) {
    const fallbackMessage =
      error instanceof Error ? error.message : "Supabase stats fallback failed.";
    throw new Error(
      [
        ...errors,
        fallbackMessage,
        "Ensure your Fleet session cookie is fresh (include sb-*-auth-token from DevTools).",
      ].join(" "),
    );
  }
}
