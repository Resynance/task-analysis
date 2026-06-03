import type { PrismaClient } from "@/generated/prisma/client";
import {
  detectAiWithPangramBatch,
  pangramAiScorePercent,
  topPangramWindows,
  type PangramDetectionResult,
} from "@/lib/pangram-ai-detection";
import type { OffboardingPangramAuthenticityTask } from "@/lib/offboarding-review-authenticity-types";
import { OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS } from "@/lib/offboarding-review-shared";
import { analyzeUserTaskAuthenticity } from "@/lib/user-task-authenticity-analysis";
import type { UserTaskAuthenticityTaskResult } from "@/lib/user-task-authenticity-types";

export type {
  OffboardingPangramAuthenticityTask,
  OffboardingPangramTaskAnalysis,
} from "@/lib/offboarding-review-authenticity-types";

export {
  offboardingPangramTaskAiScore,
  summarizeOffboardingPangramAuthenticity,
} from "@/lib/offboarding-review-authenticity-summary";

export type OffboardingPangramAuthenticityAnalysis = {
  loadError: string | null;
  pangramError: string | null;
  tasks: OffboardingPangramAuthenticityTask[];
};

function attachPangramResult(
  task: UserTaskAuthenticityTaskResult,
  pangram: PangramDetectionResult,
): OffboardingPangramAuthenticityTask {
  const aiScorePercent = pangramAiScorePercent(pangram);
  return {
    ...task,
    pangram: {
      ...pangram,
      aiScorePercent,
      topWindows: topPangramWindows(pangram),
    },
  };
}

function firstPangramError(results: PangramDetectionResult[]): string | null {
  for (const result of results) {
    if (result.error) return result.error;
  }
  return null;
}

export async function analyzeOffboardingAuthenticityWithPangram(
  prisma: PrismaClient,
  input: {
    userId: string;
    maxTasks?: number;
  },
): Promise<OffboardingPangramAuthenticityAnalysis> {
  const analysis = await analyzeUserTaskAuthenticity(prisma, {
    runLlm: false,
    userIds: [input.userId],
    authorCount: 1,
    productionLifecycleOnly: true,
    maxTasks: input.maxTasks ?? OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS,
  });

  if (analysis.loadError || analysis.tasks.length === 0) {
    return {
      loadError: analysis.loadError,
      pangramError: null,
      tasks: [],
    };
  }

  const pangramResults = await detectAiWithPangramBatch(
    analysis.tasks.map((task) => task.text),
  );
  const pangramError = firstPangramError(pangramResults);

  const tasks = analysis.tasks.map((task, index) =>
    attachPangramResult(task, pangramResults[index] ?? emptyPangram(index)),
  );

  return {
    loadError: null,
    pangramError,
    tasks,
  };
}

function emptyPangram(index: number): PangramDetectionResult {
  return {
    headline: null,
    predictionShort: null,
    prediction: null,
    fractionAi: null,
    fractionAiAssisted: null,
    fractionHuman: null,
    windows: [],
    error: `Missing Pangram result for task index ${index}.`,
  };
}
