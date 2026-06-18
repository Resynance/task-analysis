export type CoreTeamReportsBatchStep = "fleet" | "slack" | "report";

export type CoreTeamReportsBatchProgressEvent =
  | { type: "start"; total: number; toProcess: number; skippedExisting: number }
  | { type: "keepalive" }
  | {
      type: "applicant_start";
      index: number;
      total: number;
      userId: string;
      displayName: string;
    }
  | {
      type: "applicant_skipped";
      userId: string;
      displayName: string;
      reportFile: string;
    }
  | { type: "step_start"; userId: string; step: CoreTeamReportsBatchStep }
  | { type: "step_done"; userId: string; step: CoreTeamReportsBatchStep }
  | {
      type: "step_error";
      userId: string;
      step: CoreTeamReportsBatchStep;
      error: string;
    }
  | {
      type: "applicant_done";
      userId: string;
      displayName: string;
      reportFile: string | null;
      errors: string[];
      reused?: boolean;
    }
  | {
      type: "complete";
      filename: string;
      downloadUrl: string;
      reportCount: number;
      generatedCount: number;
      skippedCount: number;
      failedCount: number;
    }
  | { type: "error"; message: string };

export type CoreTeamReportsBatchOptions = {
  userIds?: string[];
  refreshFleet?: boolean;
  runSlackAnalysis?: boolean;
  /** When true (default), reuse PDFs from the latest batch zip for applicants already reported. */
  skipExisting?: boolean;
};
