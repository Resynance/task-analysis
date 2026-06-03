import type { PrismaClient } from "@/generated/prisma/client";
import { OFFBOARDING_TEMPLATING_MAX_TASKS } from "@/lib/offboarding-review-shared";
import type { OffboardingReviewTemplatingSnapshot } from "@/lib/offboarding-review-shared";
import {
  isSuspectedTemplatedTask,
  templateGroupStatsFromTaskTexts,
} from "@/lib/offboarding-review-templating-shared";
import { analyzeUserTaskAuthenticity } from "@/lib/user-task-authenticity-analysis";
import type { UserTaskAuthenticityTaskResult } from "@/lib/user-task-authenticity-types";

export {
  groupTasksByOpeningTemplate,
  isSuspectedTemplatedTask,
  OFFBOARDING_TEMPLATING_SUSPECTED_GROUP_MIN,
  OFFBOARDING_TEMPLATING_SUSPECTED_OVERLAP_MIN,
  OFFBOARDING_TEMPLATING_SUSPECTED_SCORE_MIN,
  templateGroupStatsFromTaskTexts,
  templatingSignalScore,
} from "@/lib/offboarding-review-templating-shared";

export function buildOffboardingTemplatingSnapshot(
  tasks: UserTaskAuthenticityTaskResult[],
  checkedAtIso: string,
  loadError: string | null,
): OffboardingReviewTemplatingSnapshot {
  if (loadError) {
    return {
      status: "failed",
      checkedAtIso,
      taskCount: 0,
      suspectedTaskCount: 0,
      templateGroupCount: 0,
      maxTemplateGroupSize: null,
      maxPairwiseOverlapPercent: null,
      error: loadError,
    };
  }

  const suspected = tasks.filter(isSuspectedTemplatedTask);
  const groupStats = templateGroupStatsFromTaskTexts(tasks);
  const maxFromTasks =
    tasks.length > 0 ? Math.max(...tasks.map((task) => task.templateGroupSize)) : 1;
  const maxPairwiseOverlap =
    tasks.length > 0
      ? Math.max(...tasks.map((task) => task.nearestNeighbor?.score ?? 0))
      : null;

  return {
    status: "completed",
    checkedAtIso,
    taskCount: tasks.length,
    suspectedTaskCount: suspected.length,
    templateGroupCount: groupStats.templateGroupCount,
    maxTemplateGroupSize: Math.max(groupStats.maxTemplateGroupSize, maxFromTasks),
    maxPairwiseOverlapPercent:
      maxPairwiseOverlap != null && tasks.length > 0 ? maxPairwiseOverlap : null,
    error: null,
  };
}

export async function runOffboardingTemplatingAnalysis(
  prisma: PrismaClient,
  input: { userId: string },
): Promise<{ tasks: UserTaskAuthenticityTaskResult[]; loadError: string | null }> {
  const analysis = await analyzeUserTaskAuthenticity(prisma, {
    runLlm: false,
    userIds: [input.userId],
    authorCount: 1,
    productionLifecycleOnly: true,
    maxTasks: OFFBOARDING_TEMPLATING_MAX_TASKS,
  });
  return {
    tasks: analysis.tasks,
    loadError: analysis.loadError,
  };
}

export async function runOffboardingTemplatingCheck(
  prisma: PrismaClient,
  input: { userId: string },
): Promise<OffboardingReviewTemplatingSnapshot> {
  const checkedAtIso = new Date().toISOString();
  try {
    const { tasks, loadError } = await runOffboardingTemplatingAnalysis(prisma, input);
    return buildOffboardingTemplatingSnapshot(
      tasks,
      checkedAtIso,
      loadError,
    );
  } catch (error) {
    return {
      status: "failed",
      checkedAtIso,
      taskCount: 0,
      suspectedTaskCount: 0,
      templateGroupCount: 0,
      maxTemplateGroupSize: null,
      maxPairwiseOverlapPercent: null,
      error:
        error instanceof Error ? error.message : "Failed to run templating check",
    };
  }
}
