import {
  buildExpertRouterStateTree,
  loadOffboardingFleetApiConfig,
  patchOffboardingFleetApiConfig,
} from "@/lib/offboarding-fleet-api-config";

const ACTION_ID_PATTERN = /[0-9a-f]{40}/g;
const CHUNK_PATH_PATTERN = /\/_next\/static\/chunks\/[^"'\\\s)]+/g;
const STATS_TERMS = [
  "totalSubmissions",
  "avgCreationTimeSeconds",
  "tasksNeedingReview",
  "acceptanceRate",
];

type DiscoveredActionCache = {
  action: string;
  xDeploymentId?: string;
  cachedAtMs: number;
};

let discoveredActionCache: DiscoveredActionCache | null = null;
const DISCOVERY_CACHE_TTL_MS = 60 * 60 * 1000;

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

function uniqueActionCandidates(text: string): string[] {
  return [...new Set(text.match(ACTION_ID_PATTERN) ?? [])];
}

function prioritizedActionCandidates(chunks: string[]): string[] {
  const prioritized: string[] = [];
  const fallback: string[] = [];

  for (const js of chunks) {
    const ids = uniqueActionCandidates(js);
    if (ids.length === 0) continue;

    const hasStatsTerm = STATS_TERMS.some((term) => js.includes(term));
    if (hasStatsTerm) {
      const nearStats = [
        ...js.matchAll(
          /createServerReference\("([0-9a-f]{40})"\)[\s\S]{0,1200}totalSubmissions/g,
        ),
        ...js.matchAll(
          /createServerReference\("([0-9a-f]{40})"\)[\s\S]{0,1200}avgCreationTimeSeconds/g,
        ),
      ].map((match) => match[1]);
      prioritized.push(...nearStats, ...ids);
    } else {
      fallback.push(...ids);
    }
  }

  return [...new Set([...prioritized, ...fallback])];
}

export async function fetchExpertPageBundleText(input: {
  cookie: string;
  userId: string;
  dashboardOrigin: string;
  routerTreeTemplate?: string;
}): Promise<{ html: string; rsc: string; chunkPaths: string[] }> {
  const userId = input.userId.trim();
  const url = `${input.dashboardOrigin}/dashboard/data/experts/${encodeURIComponent(userId)}`;
  const routerTree = buildExpertRouterStateTree(input.routerTreeTemplate, userId);
  const headers = { cookie: input.cookie.trim() };

  const [html, rsc] = await Promise.all([
    fetch(url, { headers, cache: "no-store" }).then((res) => res.text()),
    fetch(url, {
      headers: {
        ...headers,
        accept: "text/x-component",
        RSC: "1",
        "next-router-state-tree": routerTree,
      },
      cache: "no-store",
    }).then((res) => res.text()),
  ]);

  const chunkPaths = [
    ...new Set(
      [...`${html}\n${rsc}`.matchAll(CHUNK_PATH_PATTERN)].map((match) => match[0]),
    ),
  ];

  return { html, rsc, chunkPaths };
}

export async function loadExpertPageChunkSources(input: {
  cookie: string;
  dashboardOrigin: string;
  chunkPaths: string[];
}): Promise<string[]> {
  const headers = { cookie: input.cookie.trim() };
  const chunks: string[] = [];
  const concurrency = 6;
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= input.chunkPaths.length) return;
      const path = input.chunkPaths[index];
      try {
        const js = await fetch(`${input.dashboardOrigin}${path}`, {
          headers,
          cache: "no-store",
        }).then((res) => res.text());
        chunks.push(js);
      } catch {
        /* skip broken chunk */
      }
    }
  }

  const workers = Math.min(concurrency, Math.max(1, input.chunkPaths.length));
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return chunks;
}

export async function probeExpertTaskStatsAction(input: {
  cookie: string;
  userId: string;
  dashboardOrigin: string;
  action: string;
  routerTreeTemplate?: string;
  xDeploymentId?: string;
}): Promise<boolean> {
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
  const body = await res.text();
  if (!res.ok) return false;
  return body.includes("avgCreationTimeSeconds");
}

async function discoverExpertTaskStatsActionForOrigin(input: {
  cookie: string;
  userId: string;
  dashboardOrigin: string;
  routerTreeTemplate?: string;
  xDeploymentId?: string;
}): Promise<string | null> {
  const bundle = await fetchExpertPageBundleText(input);
  const chunks = await loadExpertPageChunkSources({
    cookie: input.cookie,
    dashboardOrigin: input.dashboardOrigin,
    chunkPaths: bundle.chunkPaths,
  });
  const candidates = prioritizedActionCandidates(chunks);
  if (candidates.length === 0) return null;

  const maxAttempts = Math.min(candidates.length, 40);
  for (let index = 0; index < maxAttempts; index += 1) {
    const action = candidates[index];
    const ok = await probeExpertTaskStatsAction({
      ...input,
      action,
    });
    if (ok) return action;
  }

  return null;
}

export async function discoverExpertTaskStatsAction(input: {
  cookie: string;
  userId: string;
}): Promise<string | null> {
  const cached = discoveredActionCache;
  if (cached && Date.now() - cached.cachedAtMs < DISCOVERY_CACHE_TTL_MS) {
    const stillValid = await probeExpertTaskStatsAction({
      cookie: input.cookie,
      userId: input.userId,
      dashboardOrigin: loadOffboardingFleetApiConfig().dashboardOrigin,
      action: cached.action,
      routerTreeTemplate: loadOffboardingFleetApiConfig().expertRouterStateTreeTemplate,
      xDeploymentId: cached.xDeploymentId,
    });
    if (stillValid) return cached.action;
    discoveredActionCache = null;
  }

  const config = loadOffboardingFleetApiConfig();
  for (const dashboardOrigin of [
    config.dashboardOrigin,
    alternateDashboardOrigin(config.dashboardOrigin),
  ]) {
    if (!dashboardOrigin) continue;
    const action = await discoverExpertTaskStatsActionForOrigin({
      cookie: input.cookie,
      userId: input.userId,
      dashboardOrigin,
      routerTreeTemplate: config.expertRouterStateTreeTemplate,
      xDeploymentId: config.xDeploymentId,
    });
    if (!action) continue;

    discoveredActionCache = {
      action,
      xDeploymentId: config.xDeploymentId,
      cachedAtMs: Date.now(),
    };
    if (action !== config.expertTaskStatsAction) {
      patchOffboardingFleetApiConfig({ expertTaskStatsAction: action });
    }
    return action;
  }

  return null;
}

export function prioritizeExpertTaskStatsActionCandidates(chunks: string[]): string[] {
  return prioritizedActionCandidates(chunks);
}

export function resetExpertTaskStatsActionDiscoveryCache(): void {
  discoveredActionCache = null;
}
