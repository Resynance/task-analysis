import "server-only";

import type { OffboardingExpertTaskStatsRecord } from "@/lib/offboarding-review-expert-task-stats-store";
import { loadOffboardingExpertTaskStatsForUser } from "@/lib/offboarding-review-expert-task-stats-store";
import {
  expertTaskStatsHasReportableAht,
  type OffboardingExpertAhtPdfInput,
} from "@/lib/offboarding-review-expert-aht-pdf";
import { refreshOffboardingExpertTaskStatsForUser } from "@/lib/offboarding-review";
import type { OffboardingReviewExpertTaskStatsSnapshot } from "@/lib/offboarding-review-shared";

function snapshotFromRecord(
  record: OffboardingExpertTaskStatsRecord | null,
): OffboardingReviewExpertTaskStatsSnapshot | null {
  if (!record) return null;
  return {
    avgCreationTimeSeconds: record.avgCreationTimeSeconds,
    fetchedAtIso: record.fetchedAtIso,
    totalSubmissions: record.totalSubmissions,
    tasksCompleted: record.tasksCompleted,
    acceptanceRate: record.acceptanceRate,
    firstDraftAhtByEnvironment: record.firstDraftAhtByEnvironment ?? [],
  };
}

function emptyStats(): OffboardingReviewExpertTaskStatsSnapshot {
  return {
    avgCreationTimeSeconds: null,
    fetchedAtIso: null,
    totalSubmissions: null,
    tasksCompleted: null,
    acceptanceRate: null,
    firstDraftAhtByEnvironment: [],
  };
}

export async function resolveOffboardingExpertAhtPdfInput(input: {
  userId: string;
  email: string | null;
  displayName?: string | null;
  cookie?: string | null;
}): Promise<OffboardingExpertAhtPdfInput | null> {
  let stats =
    snapshotFromRecord(loadOffboardingExpertTaskStatsForUser(input.userId)) ?? null;

  if (!expertTaskStatsHasReportableAht(stats ?? emptyStats()) && input.cookie?.trim()) {
    try {
      stats = await refreshOffboardingExpertTaskStatsForUser({
        cookie: input.cookie.trim(),
        userId: input.userId,
      });
    } catch {
      // Keep cached snapshot when Fleet refresh fails.
    }
  }

  if (!stats || !expertTaskStatsHasReportableAht(stats)) {
    return null;
  }

  return {
    generatedAtIso: new Date().toISOString(),
    user: {
      userId: input.userId,
      displayName:
        input.displayName?.trim() ||
        input.email?.trim() ||
        input.userId,
      email: input.email,
    },
    stats,
  };
}
