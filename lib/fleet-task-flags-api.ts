import type { SeniorReviewFlagStatus } from "@/lib/senior-review-flags-types";

export type FleetTaskFlagsApiResponse = {
  flags: unknown[];
  totalCount: number;
};

const STATUSES: SeniorReviewFlagStatus[] = ["pending", "confirmed", "dismissed"];

export async function fetchFleetTaskFlagsForStatus(input: {
  cookie: string;
  dashboardOrigin: string;
  teamIds: string[];
  status: SeniorReviewFlagStatus;
}): Promise<FleetTaskFlagsApiResponse> {
  const origin = input.dashboardOrigin.replace(/\/$/, "");
  const teamIds = input.teamIds.map((id) => id.trim()).filter(Boolean);
  if (teamIds.length === 0) {
    throw new Error("No team IDs configured for senior review flags.");
  }

  const params = new URLSearchParams({
    status: input.status,
    teamIds: teamIds.join(","),
  });
  const url = `${origin}/api/task-flags?${params.toString()}`;
  const referer = `${origin}/dashboard/senior-review`;

  const res = await fetch(url, {
    headers: {
      accept: "application/json",
      cookie: input.cookie.trim(),
      referer,
    },
    cache: "no-store",
  });

  const text = await res.text();
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        "Fleet rejected the session cookie (unauthorized). Paste a fresh fleetai.com Cookie header from DevTools while logged in.",
      );
    }
    throw new Error(
      `Fleet task-flags API returned ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new Error("Fleet task-flags API returned invalid JSON.");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Fleet task-flags API returned an unexpected payload.");
  }

  const row = parsed as Record<string, unknown>;
  const flags = Array.isArray(row.flags) ? row.flags : [];
  const totalCount =
    typeof row.totalCount === "number" && Number.isFinite(row.totalCount)
      ? row.totalCount
      : flags.length;

  return { flags, totalCount };
}

export async function fetchAllFleetTaskFlags(input: {
  cookie: string;
  dashboardOrigin: string;
  teamIds: string[];
}): Promise<Record<SeniorReviewFlagStatus, FleetTaskFlagsApiResponse>> {
  const entries = await Promise.all(
    STATUSES.map(async (status) => {
      const bucket = await fetchFleetTaskFlagsForStatus({ ...input, status });
      return [status, bucket] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<
    SeniorReviewFlagStatus,
    FleetTaskFlagsApiResponse
  >;
}

export type FleetTaskFlagResolution = "confirmed" | "dismissed";

export async function resolveFleetTaskFlag(input: {
  cookie: string;
  dashboardOrigin: string;
  flagId: string;
  resolution: FleetTaskFlagResolution;
  note: string;
}): Promise<void> {
  const origin = input.dashboardOrigin.replace(/\/$/, "");
  const flagId = input.flagId.trim();
  if (!flagId) {
    throw new Error("Flag id is required.");
  }

  const url = `${origin}/api/task-flags/${encodeURIComponent(flagId)}/resolve`;
  const referer = `${origin}/work/problems/senior-review`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      cookie: input.cookie.trim(),
      referer,
    },
    body: JSON.stringify({
      resolution: input.resolution,
      note: input.note.trim(),
    }),
    cache: "no-store",
  });

  const text = await res.text();
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        "Fleet rejected the session cookie (unauthorized). Paste a fresh fleetai.com Cookie header from DevTools while logged in.",
      );
    }
    throw new Error(
      `Fleet task-flag resolve returned ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return;
  }

  if (
    parsed &&
    typeof parsed === "object" &&
    "success" in parsed &&
    (parsed as { success?: unknown }).success === false
  ) {
    throw new Error("Fleet task-flag resolve returned success=false.");
  }
}
