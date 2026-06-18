import type { ProjectFilter } from "@/lib/task-project";
import type { PromptUserStorySource } from "@/lib/resolve-prompt-user-story";

export type TaskUserStoryAlignmentVerdict =
  | "strong"
  | "partial"
  | "weak"
  | "contradicts";

export type TaskUserStoryAlignmentRow = {
  promptId: string;
  sourceKey: string | null;
  authorKey: string;
  authorLabel: string;
  projectKey: string;
  envKey: string | null;
  envLabel: string;
  promptBody: string;
  promptPreview: string;
  userStory: string | null;
  userStorySource: PromptUserStorySource;
  userStoryPreview: string | null;
  keywordCoveragePercent: number;
  lexicalOverlapPercent: number;
  heuristicFlag: boolean;
  llm?: TaskUserStoryAlignmentLlmResult | null;
};

export type TaskUserStoryAlignmentLlmResult = {
  alignment: TaskUserStoryAlignmentVerdict;
  rationale: string;
  missingFromPrompt: string[];
  unsupportedInPrompt: string[];
};

export type TaskUserStoryAlignmentScopeDiagnostics = {
  matchProjectCount: number;
  productionCount: number;
  excludedNonProductionCount: number;
  tryoutsExcludedCount: number;
};

export type TaskUserStoryAlignmentEnvBreakdown = {
  envKey: string | null;
  envLabel: string;
  scopedTaskCount: number;
  withUserStoryCount: number;
  missingUserStoryCount: number;
  heuristicFlagCount: number;
  llmReviewedCount: number;
  misalignedCount: number;
};

export type TaskUserStoryAlignmentSummary = {
  scopedTaskCount: number;
  withUserStoryCount: number;
  missingUserStoryCount: number;
  heuristicFlagCount: number;
  llmReviewedCount: number;
  misalignedCount: number;
  scopeDiagnostics: TaskUserStoryAlignmentScopeDiagnostics;
};

export type TaskUserStoryAlignmentReport = {
  projectFilter: ProjectFilter;
  projectLabel: string;
  minKeywordCoveragePercent: number;
  summary: TaskUserStoryAlignmentSummary;
  envBreakdown: TaskUserStoryAlignmentEnvBreakdown[];
  missingStory: TaskUserStoryAlignmentRow[];
  rows: TaskUserStoryAlignmentRow[];
  loadLimit: number;
  truncated: boolean;
};

export type TaskUserStoryAlignmentPageData = {
  projectFilterOptions: ProjectFilter[];
  requestedProject: ProjectFilter;
  scopeReady: boolean;
  report: TaskUserStoryAlignmentReport | null;
};
