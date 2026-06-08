import type { PrismaClient } from "@/generated/prisma/client";
import { buildFeedbackFollowThroughReportContext } from "@/lib/offboarding-feedback-follow-through-report-context";
import { saveOffboardingFeedbackFollowThroughReportContext } from "@/lib/offboarding-feedback-follow-through-context-store";
import {
  analyzeRecentTasksFeedbackFollowThrough,
  countRevisionFeedbackInTasks,
} from "@/lib/offboarding-recent-tasks-feedback-analysis";
import type { RecentTaskFeedbackAnalysisResponse } from "@/lib/offboarding-recent-tasks-feedback-analysis-types";
import { saveOffboardingRecentTasksFeedbackAnalysis } from "@/lib/offboarding-recent-tasks-feedback-analysis-store";
import {
  failedOffboardingFeedbackFollowThroughSnapshot,
  offboardingFeedbackFollowThroughSnapshotFromAnalysis,
} from "@/lib/offboarding-review-feedback-follow-through-snapshot";
import { fetchOffboardingUserRecentTasksForFeedbackAnalysis } from "@/lib/offboarding-review-recent-tasks";
import type { OffboardingReviewFeedbackFollowThroughSnapshot } from "@/lib/offboarding-review-shared";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";

export type OffboardingFeedbackFollowThroughRunResult = {
  snapshot: OffboardingReviewFeedbackFollowThroughSnapshot;
  analysis: RecentTaskFeedbackAnalysisResponse | null;
};

export async function runOffboardingFeedbackFollowThrough(
  prisma: PrismaClient,
  input: {
    cookie: string;
    userId: string;
    email: string | null;
    displayName: string;
    relevantTaskIds?: string[];
  },
): Promise<OffboardingFeedbackFollowThroughRunResult> {
  try {
    const loaded = await fetchOffboardingUserRecentTasksForFeedbackAnalysis({
      cookie: input.cookie,
      userId: input.userId,
      displayName: input.displayName,
      email: input.email,
      relevantTaskIds: input.relevantTaskIds,
    });

    if (loaded.tasks.length === 0) {
      return {
        snapshot: failedOffboardingFeedbackFollowThroughSnapshot(
          "No production tasks with version history found for this user.",
        ),
        analysis: null,
      };
    }

    const revisionCount = countRevisionFeedbackInTasks(loaded.tasks);
    if (revisionCount === 0) {
      const nowIso = new Date().toISOString();
      return {
        snapshot: {
          status: "completed",
          checkedAtIso: nowIso,
          revisionCount: 0,
          ignoredCount: 0,
          partialCount: 0,
          addressedCount: 0,
          taskCount: loaded.tasks.length,
          flaggedTaskCount: loaded.flaggedTaskCount,
          error: null,
        },
        analysis: null,
      };
    }

    const llmConfig = await resolveLlmConfig(prisma);
    assertLlmConfigured(llmConfig);

    const analysis = await analyzeRecentTasksFeedbackFollowThrough({
      displayName: input.displayName,
      tasks: loaded.tasks,
      llmConfig,
    });

    await saveOffboardingRecentTasksFeedbackAnalysis(
      { userId: input.userId, email: input.email },
      analysis,
    );
    await saveOffboardingFeedbackFollowThroughReportContext(
      { userId: input.userId, email: input.email },
      buildFeedbackFollowThroughReportContext(loaded.tasks),
    );

    return {
      snapshot: offboardingFeedbackFollowThroughSnapshotFromAnalysis(analysis, {
        flaggedTaskCount: loaded.flaggedTaskCount,
      }),
      analysis,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to run feedback follow-through analysis";
    return {
      snapshot: failedOffboardingFeedbackFollowThroughSnapshot(message),
      analysis: null,
    };
  }
}
