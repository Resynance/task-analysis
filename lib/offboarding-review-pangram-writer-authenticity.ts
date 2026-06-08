import type { PrismaClient } from "@/generated/prisma/client";
import type { OffboardingPangramTaskAnalysis } from "@/lib/offboarding-review-authenticity-types";
import type { OffboardingAuthenticityTask } from "@/lib/offboarding-review-authenticity-types";
import { OFFBOARDING_PANGRAM_WRITER_AUTHENTICITY_MAX_TASKS } from "@/lib/offboarding-review-shared";
import {
  detectAiWithPangramBatch,
  pangramAiScorePercent,
  topPangramWindows,
  type PangramDetectionResult,
} from "@/lib/pangram-ai-detection";
import {
  loadFlaggedAuthenticityInputTasks,
  mergeOffboardingAuthenticityTasksWithFlagged,
} from "@/lib/offboarding-review-flagged-authenticity-tasks";
import {
  analyzeUserTaskAuthenticity,
  deterministicAuthenticityResultsFromInputTasks,
} from "@/lib/user-task-authenticity-analysis";

export type OffboardingPangramWriterAuthenticityAnalysis = {
  loadError: string | null;
  pangramError: string | null;
  usedProductionOnly: boolean;
  tasks: OffboardingAuthenticityTask[];
};

function mapPangramResult(result: PangramDetectionResult): OffboardingPangramTaskAnalysis {
  const topWindows = topPangramWindows(result).map((window) => ({
    text: window.text,
    label: window.label,
    aiAssistanceScore: window.aiAssistanceScore,
    confidence: window.confidence,
    startIndex: window.startIndex,
    endIndex: window.endIndex,
  }));

  return {
    headline: result.headline,
    predictionShort: result.predictionShort,
    prediction: result.prediction,
    fractionAi: result.fractionAi,
    fractionAiAssisted: result.fractionAiAssisted,
    fractionHuman: result.fractionHuman,
    windows: result.windows.map((window) => ({
      text: window.text,
      label: window.label,
      aiAssistanceScore: window.aiAssistanceScore,
      confidence: window.confidence,
      startIndex: window.startIndex,
      endIndex: window.endIndex,
    })),
    error: result.error,
    aiScorePercent: pangramAiScorePercent(result),
    topWindows,
  };
}

async function loadWriterAuthenticityTasks(
  prisma: PrismaClient,
  input: { userId: string; maxTasks: number; relevantTaskIds?: string[] },
): Promise<{
  tasks: OffboardingAuthenticityTask[];
  loadError: string | null;
  usedProductionOnly: boolean;
}> {
  const mergeWithFlagged = async (
    standard: OffboardingAuthenticityTask[],
    usedProductionOnly: boolean,
    loadError: string | null,
  ) => {
    const flaggedInput = await loadFlaggedAuthenticityInputTasks(prisma, {
      userId: input.userId,
      relevantTaskIds: input.relevantTaskIds ?? [],
    });
    const flaggedTasks = deterministicAuthenticityResultsFromInputTasks(
      flaggedInput.tasks,
    );
    const tasks = mergeOffboardingAuthenticityTasksWithFlagged(
      flaggedTasks,
      standard,
      input.maxTasks,
    );
    return {
      tasks,
      loadError: tasks.length > 0 ? null : loadError,
      usedProductionOnly,
    };
  };
  const productionAnalysis = await analyzeUserTaskAuthenticity(prisma, {
    runLlm: false,
    userIds: [input.userId],
    authorCount: 1,
    productionLifecycleOnly: true,
    maxTasks: input.maxTasks,
  });

  if (productionAnalysis.loadError && productionAnalysis.tasks.length === 0) {
    return mergeWithFlagged([], false, productionAnalysis.loadError);
  }

  if (productionAnalysis.tasks.length >= input.maxTasks) {
    return mergeWithFlagged(productionAnalysis.tasks, true, null);
  }

  const recentAnalysis = await analyzeUserTaskAuthenticity(prisma, {
    runLlm: false,
    userIds: [input.userId],
    authorCount: 1,
    productionLifecycleOnly: false,
    maxTasks: input.maxTasks,
  });

  if (recentAnalysis.loadError && recentAnalysis.tasks.length === 0) {
    return mergeWithFlagged(
      productionAnalysis.tasks,
      false,
      productionAnalysis.tasks.length > 0
        ? null
        : recentAnalysis.loadError ?? "No tasks with prompt text found for this user.",
    );
  }

  return mergeWithFlagged(recentAnalysis.tasks, false, null);
}

export async function analyzeOffboardingPangramWriterAuthenticity(
  prisma: PrismaClient,
  input: {
    userId: string;
    maxTasks?: number;
    relevantTaskIds?: string[];
  },
): Promise<OffboardingPangramWriterAuthenticityAnalysis> {
  const maxTasks = input.maxTasks ?? OFFBOARDING_PANGRAM_WRITER_AUTHENTICITY_MAX_TASKS;
  const loaded = await loadWriterAuthenticityTasks(prisma, {
    userId: input.userId.trim(),
    maxTasks,
    relevantTaskIds: input.relevantTaskIds,
  });

  if (loaded.loadError || loaded.tasks.length === 0) {
    return {
      loadError:
        loaded.loadError ??
        "No tasks with prompt text found for this user.",
      pangramError: null,
      usedProductionOnly: loaded.usedProductionOnly,
      tasks: [],
    };
  }

  try {
    const pangramResults = await detectAiWithPangramBatch(
      loaded.tasks.map((task) => task.text),
    );
    const tasks = loaded.tasks.map((task, index) => ({
      ...task,
      pangram: mapPangramResult(pangramResults[index]!),
    }));

    const errors = pangramResults
      .map((result) => result.error?.trim())
      .filter((message): message is string => !!message);
    const pangramError =
      errors.length === pangramResults.length
        ? (errors[0] ?? "Pangram detection failed for all tasks.")
        : null;

    return {
      loadError: null,
      pangramError,
      usedProductionOnly: loaded.usedProductionOnly,
      tasks,
    };
  } catch (error) {
    return {
      loadError: null,
      pangramError:
        error instanceof Error ? error.message : "Failed to run Pangram AI detection",
      usedProductionOnly: loaded.usedProductionOnly,
      tasks: loaded.tasks,
    };
  }
}
