import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import { fetchUserProvidedQaFeedbackCount } from "@/lib/fleet-user-provided-feedback";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import {
  fetchAndSaveOffboardingUserFleetFeedback,
  loadOffboardingFleetFeedbackFile,
} from "@/lib/offboarding-review-fleet-feedback";
import { collectSeniorReviewFlagFlaggers } from "@/lib/senior-review-flags-shared";
import {
  cachedFleetFeedbackCountForFlagger,
  loadSeniorReviewFlagFlaggerFeedbackCountsStore,
  upsertSeniorReviewFlagFlaggerFeedbackCount,
} from "@/lib/senior-review-flags-flagger-feedback-counts";
import type {
  SeniorReviewFlagFleetFeedbackCache,
  SeniorReviewFlagsSnapshot,
} from "@/lib/senior-review-flags-types";

export type SeniorReviewFlagFlaggerFeedbackFetchMode = "counts" | "full";

const COUNT_REFRESH_CONCURRENCY = 8;

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index]!);
    }
  }

  const workers = Math.min(concurrency, Math.max(1, items.length));
  await Promise.all(Array.from({ length: workers }, () => runWorker()));
  return results;
}

export function loadCachedFleetFeedbackCountsForFlaggers(
  flaggers: Array<{ flaggerId: string | null }>,
): Record<string, SeniorReviewFlagFleetFeedbackCache> {
  const countsStore = loadSeniorReviewFlagFlaggerFeedbackCountsStore();
  const out: Record<string, SeniorReviewFlagFleetFeedbackCache> = {};
  for (const row of flaggers) {
    const userId = row.flaggerId?.trim();
    if (!userId) continue;
    const cached = cachedFleetFeedbackCountForFlagger(userId, countsStore);
    if (!cached) continue;
    out[userId.toLowerCase()] = cached;
  }
  return out;
}

export function loadCachedFleetFeedbackCountsForSnapshot(
  snapshot: SeniorReviewFlagsSnapshot,
): Record<string, SeniorReviewFlagFleetFeedbackCache> {
  return loadCachedFleetFeedbackCountsForFlaggers(collectSeniorReviewFlagFlaggers(snapshot));
}

async function refreshFlaggerFeedbackCount(
  cookie: string,
  flagger: {
    flaggerId: string;
    fullName: string | null;
    email: string | null;
  },
): Promise<SeniorReviewFlagFleetFeedbackCache> {
  const apiConfig = loadOffboardingFleetApiConfig();
  const config = toFleetSupabaseConfig(apiConfig);
  const accessToken = resolveFleetAccessToken({
    cookie,
    supabaseRef: apiConfig.supabaseRef,
    cookieOnly: true,
  });

  const feedbackCount = await fetchUserProvidedQaFeedbackCount(
    { config, accessToken },
    flagger.flaggerId,
    { excludeSystem: true },
  );
  const fetchedAtIso = new Date().toISOString();
  upsertSeniorReviewFlagFlaggerFeedbackCount(flagger.flaggerId, {
    feedbackCount,
    fetchedAtIso,
  });
  return { feedbackCount, fetchedAtIso };
}

export async function fetchFleetFeedbackForSeniorReviewFlaggers(
  prisma: PrismaClient,
  input: {
    cookie: string;
    flaggers: Array<{
      flaggerId: string | null;
      fullName: string | null;
      email: string | null;
    }>;
    mode?: SeniorReviewFlagFlaggerFeedbackFetchMode;
  },
): Promise<{
  updated: Record<string, SeniorReviewFlagFleetFeedbackCache>;
  failures: Array<{ userId: string; displayName: string | null; error: string }>;
  countRefreshed: number;
  fullFetched: number;
}> {
  const mode = input.mode ?? "counts";
  const updated: Record<string, SeniorReviewFlagFleetFeedbackCache> = {};
  const failures: Array<{ userId: string; displayName: string | null; error: string }> =
    [];
  let countRefreshed = 0;
  let fullFetched = 0;

  const flaggersWithIds = input.flaggers.flatMap((flagger) => {
    const userId = flagger.flaggerId?.trim();
    return userId ? [{ ...flagger, flaggerId: userId }] : [];
  });

  if (mode === "counts") {
    await mapWithConcurrency(flaggersWithIds, COUNT_REFRESH_CONCURRENCY, async (flagger) => {
      const key = flagger.flaggerId.toLowerCase();
      try {
        const entry = await refreshFlaggerFeedbackCount(input.cookie, flagger);
        updated[key] = entry;
        countRefreshed += 1;
      } catch (error) {
        failures.push({
          userId: flagger.flaggerId,
          displayName: flagger.fullName,
          error: error instanceof Error ? error.message : "Fleet feedback count failed.",
        });
      }
    });
    return { updated, failures, countRefreshed, fullFetched };
  }

  for (const flagger of flaggersWithIds) {
    const key = flagger.flaggerId.toLowerCase();
    try {
      const result = await fetchAndSaveOffboardingUserFleetFeedback(prisma, {
        cookie: input.cookie,
        userId: flagger.flaggerId,
        displayName: flagger.fullName,
        email: flagger.email,
      });
      const entry = {
        feedbackCount: result.payload.feedbackCount,
        fetchedAtIso: result.payload.fetchedAtIso,
      };
      updated[key] = entry;
      upsertSeniorReviewFlagFlaggerFeedbackCount(flagger.flaggerId, entry);
      fullFetched += 1;
    } catch (error) {
      const existing = loadOffboardingFleetFeedbackFile(flagger.flaggerId);
      if (existing) {
        try {
          const entry = await refreshFlaggerFeedbackCount(input.cookie, flagger);
          updated[key] = entry;
          countRefreshed += 1;
          continue;
        } catch {
          /* fall through to failure */
        }
      }
      failures.push({
        userId: flagger.flaggerId,
        displayName: flagger.fullName,
        error: error instanceof Error ? error.message : "Fleet feedback fetch failed.",
      });
    }
  }

  return { updated, failures, countRefreshed, fullFetched };
}
