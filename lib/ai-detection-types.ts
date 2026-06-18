import type { EnvFilter } from "@/lib/task-environment";
import type { ProjectFilter } from "@/lib/task-project";

export const AI_DETECTION_WINDOW_DAYS = 7;
export const AI_DETECTION_LOAD_LIMIT = 400;
export const AI_DETECTION_LLM_TASK_LIMIT = 48;

export type AiDetectionRisk = "low" | "medium" | "high";

export type AiDetectionScopeDiagnostics = {
  matchProjectEnvCount: number;
  productionCount: number;
  inWindowCount: number;
  excludedNonProductionCount: number;
  excludedOutsideWindowCount: number;
  tryoutsExcludedCount: number;
  emptyBodyCount: number;
};

export type AiDetectionLlmResult = {
  risk: AiDetectionRisk;
  aiGeneratedScore: number;
  rationale: string;
  evidence: string[];
};

export type AiDetectionTaskRow = {
  promptId: string;
  sourceKey: string | null;
  authorKey: string;
  authorLabel: string;
  authorUserId: string | null;
  authorEmail: string | null;
  matchedInUsersJson: boolean;
  projectKey: string;
  envKey: string | null;
  envLabel: string;
  promptPreview: string;
  sourceCreatedIso: string | null;
  lifecycleStatus: string | null;
  llm: AiDetectionLlmResult | null;
  llmAnalyzedAtIso: string | null;
};

export type AiDetectionReport = {
  projectFilter: ProjectFilter;
  envFilter: EnvFilter;
  projectLabel: string;
  envLabel: string;
  windowDays: number;
  windowStartIso: string;
  windowEndIso: string;
  summary: {
    scopedTaskCount: number;
    llmReviewedCount: number;
    llmCachedCount: number;
    llmPendingCount: number;
    llmNewlyReviewedCount: number;
    highRiskCount: number;
    mediumRiskCount: number;
    scopeDiagnostics: AiDetectionScopeDiagnostics;
  };
  resultsStoreUpdatedAtIso: string | null;
  rows: AiDetectionTaskRow[];
  loadLimit: number;
  truncated: boolean;
};

export type AiDetectionPageData = {
  projectFilterOptions: ProjectFilter[];
  envFilterOptions: EnvFilter[];
  requestedProject: ProjectFilter;
  requestedEnv: EnvFilter;
  scopeReady: boolean;
  runBlockedReason: string | null;
  report: AiDetectionReport | null;
};
