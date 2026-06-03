/** Client-safe types and display helpers for recent-task feedback analysis. */

export type RecentTaskFeedbackVerdict =
  | "addressed"
  | "partially_addressed"
  | "ignored_or_missed"
  | "not_applicable";

export type RecentTaskFeedbackItemAnalysis = {
  feedbackId: number | string;
  verdict: RecentTaskFeedbackVerdict;
  rationale: string;
};

export type RecentTaskFeedbackTaskAnalysis = {
  taskKey: string;
  taskSummary: string;
  items: RecentTaskFeedbackItemAnalysis[];
};

export type RecentTaskFeedbackAnalysisResult = {
  overallSummary: string;
  tasks: RecentTaskFeedbackTaskAnalysis[];
  patterns?: string[];
};

export type RecentTaskFeedbackAnalysisResponse = {
  generatedAtIso: string;
  model: string;
  provider: "openrouter" | "lmstudio" | "remote_api";
  taskCount: number;
  revisionFeedbackCount: number;
  analysis: RecentTaskFeedbackAnalysisResult;
};

export function recentTaskFeedbackVerdictLabel(
  verdict: RecentTaskFeedbackVerdict,
): string {
  switch (verdict) {
    case "addressed":
      return "Addressed";
    case "partially_addressed":
      return "Partially addressed";
    case "ignored_or_missed":
      return "Ignored / missed";
    case "not_applicable":
      return "Not applicable";
  }
}
