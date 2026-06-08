import type { PrismaClient } from "@/generated/prisma/client";
import {
  OFFBOARDING_AUTHENTICITY_LLM_MODEL,
  resolveOffboardingAuthenticityLlmConfig,
} from "@/lib/offboarding-review-authenticity-llm";
import type { OffboardingAuthenticityTask } from "@/lib/offboarding-review-authenticity-types";
import { OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS } from "@/lib/offboarding-review-shared";
import {
  analyzeUserTaskAuthenticity,
  attachAuthenticityLlmReviewToTasks,
  deterministicAuthenticityResultsFromInputTasks,
} from "@/lib/user-task-authenticity-analysis";
import type { UserTaskAuthenticityAnalysis } from "@/lib/user-task-authenticity-types";
import { loadQaReviewedAuthenticityInputTasks } from "@/lib/offboarding-review-authenticity-extended-tasks";
import {
  loadFlaggedAuthenticityInputTasks,
  mergeOffboardingAuthenticityTasksWithFlagged,
} from "@/lib/offboarding-review-flagged-authenticity-tasks";

export type {
  OffboardingAuthenticityTask,
  OffboardingPangramAuthenticityTask,
  OffboardingPangramTaskAnalysis,
} from "@/lib/offboarding-review-authenticity-types";

export {
  offboardingAuthenticityTaskAiScore,
  offboardingPangramTaskAiScore,
  summarizeOffboardingAuthenticity,
  summarizeOffboardingPangramAuthenticity,
} from "@/lib/offboarding-review-authenticity-summary";

export type OffboardingAuthenticityAnalysis = {
  loadError: string | null;
  llmError: string | null;
  llmModel: string | null;
  llmSummary: UserTaskAuthenticityAnalysis["summary"]["llmSummary"];
  tasks: OffboardingAuthenticityTask[];
};

/** @deprecated Alias for older imports. */
export type OffboardingPangramAuthenticityAnalysis = OffboardingAuthenticityAnalysis;

export async function analyzeOffboardingAuthenticity(
  prisma: PrismaClient,
  input: {
    userId: string;
    maxTasks?: number;
    relevantTaskIds?: string[];
  },
): Promise<OffboardingAuthenticityAnalysis> {
  const maxTasks = input.maxTasks ?? OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS;
  const analysis = await analyzeUserTaskAuthenticity(prisma, {
    runLlm: false,
    userIds: [input.userId],
    authorCount: 1,
    productionLifecycleOnly: true,
    maxTasks,
  });

  const flaggedInput = await loadFlaggedAuthenticityInputTasks(prisma, {
    userId: input.userId,
    relevantTaskIds: input.relevantTaskIds ?? [],
  });
  const flaggedTasks = deterministicAuthenticityResultsFromInputTasks(flaggedInput.tasks);
  const mergedTasks = mergeOffboardingAuthenticityTasksWithFlagged(
    flaggedTasks,
    analysis.tasks,
    maxTasks,
  );

  if (analysis.loadError && mergedTasks.length === 0) {
    return {
      loadError: analysis.loadError,
      llmError: null,
      llmModel: null,
      llmSummary: null,
      tasks: [],
    };
  }

  if (mergedTasks.length === 0) {
    return {
      loadError: analysis.loadError ?? "No tasks with prompt text found for this user.",
      llmError: null,
      llmModel: null,
      llmSummary: null,
      tasks: [],
    };
  }

  let llmError: string | null = null;
  let llmModel: string | null = null;
  let llmSummary: UserTaskAuthenticityAnalysis["summary"]["llmSummary"] = null;
  let tasks: OffboardingAuthenticityTask[] = mergedTasks;

  try {
    const llmCfg = await resolveOffboardingAuthenticityLlmConfig(prisma);
    const llmResult = await attachAuthenticityLlmReviewToTasks(prisma, analysis.tasks, {
      cfg: llmCfg,
      models: [OFFBOARDING_AUTHENTICITY_LLM_MODEL],
      modelSlots: 1,
    });
    llmError = llmResult.llmError;
    llmModel = llmResult.llmModel;
    llmSummary = llmResult.llmSummary;
    tasks = llmResult.tasks;
  } catch (error) {
    llmError =
      error instanceof Error ? error.message : "Failed to configure OpenRouter LLM review";
  }

  return {
    loadError: null,
    llmError,
    llmModel,
    llmSummary,
    tasks,
  };
}

/** @deprecated Use analyzeOffboardingAuthenticity — Pangram disabled. */
export const analyzeOffboardingAuthenticityWithPangram = analyzeOffboardingAuthenticity;

export async function analyzeOffboardingAuthenticityExtended(
  prisma: PrismaClient,
  input: {
    userId: string;
    cookie?: string | null;
    maxTasks?: number;
    relevantTaskIds?: string[];
  },
): Promise<OffboardingAuthenticityAnalysis> {
  const loaded = await loadQaReviewedAuthenticityInputTasks(prisma, input);
  if (loaded.loadError && loaded.tasks.length === 0) {
    return {
      loadError: loaded.loadError,
      llmError: null,
      llmModel: null,
      llmSummary: null,
      tasks: [],
    };
  }

  let llmError: string | null = null;
  let llmModel: string | null = null;
  let llmSummary: UserTaskAuthenticityAnalysis["summary"]["llmSummary"] = null;
  let tasks: OffboardingAuthenticityTask[] =
    deterministicAuthenticityResultsFromInputTasks(loaded.tasks);

  try {
    const llmCfg = await resolveOffboardingAuthenticityLlmConfig(prisma);
    const llmResult = await attachAuthenticityLlmReviewToTasks(prisma, tasks, {
      cfg: llmCfg,
      models: [OFFBOARDING_AUTHENTICITY_LLM_MODEL],
      modelSlots: 1,
    });
    llmError = llmResult.llmError;
    llmModel = llmResult.llmModel;
    llmSummary = llmResult.llmSummary;
    tasks = llmResult.tasks;
  } catch (error) {
    llmError =
      error instanceof Error ? error.message : "Failed to configure OpenRouter LLM review";
  }

  return {
    loadError: null,
    llmError,
    llmModel,
    llmSummary,
    tasks,
  };
}
