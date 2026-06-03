import type { PromptScore } from "@/generated/prisma/enums";
import type { FeedbackPromptQualityRating } from "@/lib/feedback-prompt-quality-rating";
import type { EnvFilter } from "@/lib/task-environment";
import type { ProjectFilter } from "@/lib/task-project";

export const TOP_PROMPTS_MAX_ENTRIES = 5;

/** Report pass@k (1 − Fleet pass rate) must be strictly below this (50%). */
export const TOP_PROMPTS_MAX_PASS_AT_K_SCORE = 0.5;

export type TopPromptsReportEntry = {
  rank: number;
  promptId: string;
  taskKey: string | null;
  writerLabel: string;
  writerProfileHref: string | null;
  reviewerLabel: string | null;
  aiScore: PromptScore | null;
  aiRationale: string | null;
  analyzedAt: string | null;
  qaRating: FeedbackPromptQualityRating | null;
  promptBody: string;
  guidelineName: string;
  feedbackBody: string | null;
  /** 1 − Fleet pass rate; lower is better. Null when not synced. */
  passAtKScore: number | null;
};

export type TopPromptsReportDiagnostics = {
  productionInScopeCount: number;
  productionExcellentCount: number;
  top10FeedbackInScopeCount: number;
  eligibleCount: number;
  eligiblePassAtKAndExcellentCount: number;
  matchedWithPassAtKCount: number;
};

export type TopPromptsReport = {
  projectFilter: ProjectFilter;
  envFilter: EnvFilter;
  projectLabel: string;
  envLabel: string;
  entries: TopPromptsReportEntry[];
  diagnostics: TopPromptsReportDiagnostics;
};
