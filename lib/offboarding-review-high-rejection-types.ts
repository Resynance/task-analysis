/** Client-safe types for the high task-rejection optional report. */

export type HighRejectionUnlabeledRejection = {
  taskKey: string;
  taskId: string;
  feedbackId: number;
  createdAtIso: string | null;
  promptQualityRating: string | null;
  feedbackExcerpt: string | null;
  displaySummary: string;
};

export type HighRejectionTaskMetrics = {
  taskKey: string;
  taskId: string;
  approvedCount: number;
  rejectedCount: number;
  rejectionRatePercent: number | null;
  /** Structured rejection_reason_label values from Fleet. */
  rejectionReasons: string[];
  /** Fallback context for revision-requested feedback missing a structured reason. */
  rejectionContextNotes: string[];
  lifecycleStatus: string | null;
  projectName: string | null;
  envKey: string | null;
};

export type HighRejectionMetrics = {
  taskCount: number;
  classifiedFeedbackCount: number;
  approvedCount: number;
  rejectedCount: number;
  rejectionRatePercent: number | null;
  tasksWithRejectionCount: number;
  rejectionReasonBreakdown: Array<{ reason: string; count: number }>;
  unlabeledRejectionCount: number;
  unlabeledRejections: HighRejectionUnlabeledRejection[];
  tasks: HighRejectionTaskMetrics[];
};

export type HighRejectionAnalysisResult = {
  overallSummary: string;
  patterns: string[];
  coachingNotes: string[];
};

export type OffboardingHighRejectionReport = {
  generatedAtIso: string;
  model: string | null;
  provider: "openrouter" | "lmstudio" | "remote_api" | null;
  flaggedTaskCount: number;
  metrics: HighRejectionMetrics;
  analysis: HighRejectionAnalysisResult | null;
};
