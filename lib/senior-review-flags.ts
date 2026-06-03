import { fetchAllFleetTaskFlags } from "@/lib/fleet-task-flags-api";
import { loadSeniorReviewFlagsFleetConfig } from "@/lib/senior-review-flags-config";
import { normalizeSeniorReviewFlagsSnapshot } from "@/lib/senior-review-flags-shared";
import {
  loadSeniorReviewFlagsSnapshot,
  saveSeniorReviewFlagsSnapshotRaw,
} from "@/lib/senior-review-flags-store";
import type { SeniorReviewFlagsSnapshot } from "@/lib/senior-review-flags-types";

export function getSeniorReviewFlagsDashboard(): SeniorReviewFlagsSnapshot | null {
  return loadSeniorReviewFlagsSnapshot();
}

export async function refreshSeniorReviewFlagsFromFleet(input: {
  cookie: string;
}): Promise<{
  snapshot: SeniorReviewFlagsSnapshot;
  savedPath: string;
}> {
  const config = loadSeniorReviewFlagsFleetConfig();
  const buckets = await fetchAllFleetTaskFlags({
    cookie: input.cookie,
    dashboardOrigin: config.dashboardOrigin,
    teamIds: config.teamIds,
  });

  const raw = {
    fetchedAtIso: new Date().toISOString(),
    source: "fleet-api",
    teamIds: config.teamIds,
    pending: buckets.pending,
    confirmed: buckets.confirmed,
    dismissed: buckets.dismissed,
  };

  const savedPath = saveSeniorReviewFlagsSnapshotRaw(raw);
  const snapshot = normalizeSeniorReviewFlagsSnapshot(raw);
  if (!snapshot) {
    throw new Error("Failed to normalize refreshed senior review flags.");
  }

  return { snapshot, savedPath };
}
