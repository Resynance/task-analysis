/** Client-safe types for offboarding roster sync API responses. */

import type { OffboardingReviewWorkflowStatus } from "@/lib/offboarding-review-workflow-status";

export type OffboardingRosterSyncStatusPolicy =
  | "fill_missing"
  | "sheet_wins"
  | "dashboard_wins";

export type OffboardingRosterSyncSourceKind =
  | "local_csv"
  | "published_sheet_url"
  | "google_sheets_api"
  | "manual_csv"
  | "uploaded_csv";

export type OffboardingRosterSyncConfiguredSources = {
  localCsvPath: string;
  localCsvExists: boolean;
  publishedSheetUrl: string | null;
  googleSheetId: string | null;
  googleSheetsApiConfigured: boolean;
  preferredSource: OffboardingRosterSyncSourceKind | null;
};

export type OffboardingRosterSyncFieldChange = {
  field: string;
  from: string | null;
  to: string | null;
};

export type OffboardingRosterSyncCsvUpdate = {
  email: string;
  name: string | null;
  changes: OffboardingRosterSyncFieldChange[];
};

export type OffboardingRosterSyncStatusUpdate = {
  userKey: string;
  email: string | null;
  name: string | null;
  from: OffboardingReviewWorkflowStatus | null;
  to: OffboardingReviewWorkflowStatus;
};

export type OffboardingRosterSyncPlan = {
  roster: "task_writers" | "qa_feedback";
  sourceKind: OffboardingRosterSyncSourceKind;
  sourceLabel: string;
  localCsvPath: string;
  localCsvExists: boolean;
  statusPolicy: OffboardingRosterSyncStatusPolicy;
  sourceRowCount: number;
  localCsvRowCount: number;
  addedToCsv: Array<{ email: string; name: string | null }>;
  updatedInCsv: OffboardingRosterSyncCsvUpdate[];
  unchangedCsvRows: number;
  statusUpdates: OffboardingRosterSyncStatusUpdate[];
  statusSkipped: number;
  applied: boolean;
};
