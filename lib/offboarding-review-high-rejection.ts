import type { PrismaClient } from "@/generated/prisma/client";
import {
  analyzeHighRejectionTasks,
  buildOffboardingHighRejectionReport,
} from "@/lib/offboarding-review-high-rejection-analysis";
import { computeHighRejectionMetricsFromTasks } from "@/lib/offboarding-review-high-rejection-metrics";
import {
  failedOffboardingHighRejectionSnapshot,
  offboardingHighRejectionSnapshotFromReport,
} from "@/lib/offboarding-review-high-rejection-snapshot";
import { saveOffboardingHighRejectionReport } from "@/lib/offboarding-review-high-rejection-store";
import type { OffboardingHighRejectionReport } from "@/lib/offboarding-review-high-rejection-types";
import { fetchOffboardingUserRecentTasksForFeedbackAnalysis } from "@/lib/offboarding-review-recent-tasks";
import {
  OFFBOARDING_HIGH_REJECTION_MAX_TASKS,
  type OffboardingReviewHighRejectionSnapshot,
} from "@/lib/offboarding-review-shared";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";
import { getChatModel } from "@/lib/llm";

export type OffboardingHighRejectionRunResult = {
  snapshot: OffboardingReviewHighRejectionSnapshot;
  report: OffboardingHighRejectionReport | null;
};

export async function runOffboardingHighRejectionReport(
  prisma: PrismaClient,
  input: {
    cookie: string;
    userId: string;
    email: string | null;
    displayName: string;
    relevantTaskIds?: string[];
  },
): Promise<OffboardingHighRejectionRunResult> {
  try {
    const loaded = await fetchOffboardingUserRecentTasksForFeedbackAnalysis({
      cookie: input.cookie,
      userId: input.userId,
      displayName: input.displayName,
      email: input.email,
      relevantTaskIds: input.relevantTaskIds,
      maxTasks: OFFBOARDING_HIGH_REJECTION_MAX_TASKS,
      anyLifecycle: true,
    });

    if (loaded.tasks.length === 0) {
      return {
        snapshot: failedOffboardingHighRejectionSnapshot(
          "No tasks with version history found for this user.",
        ),
        report: null,
      };
    }

    const metrics = computeHighRejectionMetricsFromTasks(loaded.tasks);
    let analysis = null;
    let model: string | null = null;
    let provider: OffboardingHighRejectionReport["provider"] = null;

    if (metrics.rejectedCount > 0) {
      const llmConfig = await resolveLlmConfig(prisma);
      assertLlmConfigured(llmConfig);
      analysis = await analyzeHighRejectionTasks({
        displayName: input.displayName,
        tasks: loaded.tasks,
        metrics,
        llmConfig,
      });
      model = getChatModel(llmConfig);
      provider = llmConfig.provider;
    }

    const report = buildOffboardingHighRejectionReport({
      tasks: loaded.tasks,
      metrics,
      flaggedTaskCount: loaded.flaggedTaskCount,
      analysis,
      model,
      provider,
    });

    await saveOffboardingHighRejectionReport(
      { userId: input.userId, email: input.email },
      report,
    );

    return {
      snapshot: offboardingHighRejectionSnapshotFromReport(report),
      report,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to run high rejection report";
    return {
      snapshot: failedOffboardingHighRejectionSnapshot(message),
      report: null,
    };
  }
}
