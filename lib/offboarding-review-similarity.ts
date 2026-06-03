import type { PrismaClient } from "@/generated/prisma/client";
import { loadPromptSimilarityCheckPage } from "@/lib/prompt-similarity-check";
import type { PromptSimilarityCheckResult } from "@/lib/prompt-similarity-check";
import type { OffboardingReviewSimilaritySnapshot } from "@/lib/offboarding-review-shared";
import { OFFBOARDING_SIMILARITY_MIN_JACCARD_PERCENT } from "@/lib/offboarding-review-shared";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

export function buildOffboardingSimilaritySnapshot(
  result: PromptSimilarityCheckResult | null,
  checkedAtIso: string,
  error: string | null,
): OffboardingReviewSimilaritySnapshot {
  if (error) {
    return {
      status: "failed",
      checkedAtIso,
      pairCount: 0,
      maxOverlapPercent: null,
      comparedTaskCount: 0,
      error,
    };
  }
  if (!result) {
    return {
      status: "failed",
      checkedAtIso,
      pairCount: 0,
      maxOverlapPercent: null,
      comparedTaskCount: 0,
      error: "Similarity check did not return results",
    };
  }
  return {
    status: "completed",
    checkedAtIso,
    pairCount: result.pairCount,
    maxOverlapPercent: result.maxOverlapPercent,
    comparedTaskCount: result.targetUserTaskCount,
    error: null,
  };
}

export async function runOffboardingSimilarityAnalysis(
  prisma: PrismaClient,
  input: { userId: string },
): Promise<{
  result: PromptSimilarityCheckResult | null;
  snapshot: OffboardingReviewSimilaritySnapshot;
  runBlockedReason: string | null;
}> {
  const checkedAtIso = new Date().toISOString();
  try {
    const page = await loadPromptSimilarityCheckPage(
      prisma,
      {
        targetUser: `id:${input.userId.toLowerCase()}`,
        scope: "environment",
        min: String(OFFBOARDING_SIMILARITY_MIN_JACCARD_PERCENT),
      },
      loadUserLookupProfiles(),
    );
    const result = page.result;
    if (!result) {
      const error = page.runBlockedReason ?? "Similarity check did not return results";
      return {
        result: null,
        snapshot: buildOffboardingSimilaritySnapshot(null, checkedAtIso, error),
        runBlockedReason: page.runBlockedReason,
      };
    }
    return {
      result,
      snapshot: buildOffboardingSimilaritySnapshot(result, checkedAtIso, null),
      runBlockedReason: null,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to run similarity check";
    return {
      result: null,
      snapshot: buildOffboardingSimilaritySnapshot(null, checkedAtIso, message),
      runBlockedReason: null,
    };
  }
}
