import { existsSync, readFileSync } from "node:fs";
import { loadOffboardingReviewAddedUsers } from "@/lib/offboarding-review-added-users";
import {
  getOffboardingReviewCsvAbsolutePath,
  type OffboardingReviewRoster,
} from "@/lib/offboarding-review-roster";
import {
  loadOffboardingReviewUserNotes,
} from "@/lib/offboarding-review-user-notes";
import {
  loadOffboardingReviewUserStatuses,
  offboardingUserStatusStorageKey,
} from "@/lib/offboarding-review-user-statuses";
import type { OffboardingRosterSyncFieldChange } from "@/lib/offboarding-review-roster-sync-shared";
import {
  parseOffboardingRosterCsv,
  rosterFieldChanges,
  rosterRowMatchKey,
  serializeOffboardingRosterCsv,
  type OffboardingRosterSheetRow,
} from "@/lib/offboarding-review-roster-sync";
import {
  offboardingReviewWorkflowStatusLabel,
  resolveOffboardingReviewWorkflowStatus,
  type OffboardingReviewUserStatusRecord,
  type OffboardingReviewWorkflowStatus,
} from "@/lib/offboarding-review-workflow-status";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

export type OffboardingRosterCompareSnapshot = {
  email: string | null;
  name: string | null;
  conclusion: string | null;
  source: string | null;
  notes: string | null;
  relevantTaskIds: string[];
  workflowStatus: OffboardingReviewWorkflowStatus | null;
  userId: string | null;
  addedManually: boolean;
};

export type OffboardingRosterCompareRowRef = {
  matchKey: string;
  email: string | null;
  name: string | null;
};

export type OffboardingRosterCompareFieldDiff = OffboardingRosterSyncFieldChange;

export type OffboardingRosterCompareDifferingRow = {
  email: string | null;
  name: string | null;
  userId: string | null;
  addedManually: boolean;
  changes: OffboardingRosterCompareFieldDiff[];
};

export type OffboardingRosterCompareResult = {
  roster: OffboardingReviewRoster;
  dashboardRowCount: number;
  exportRowCount: number;
  matchedCount: number;
  inSyncCount: number;
  missingFromDashboard: OffboardingRosterCompareSnapshot[];
  onlyOnDashboard: OffboardingRosterCompareSnapshot[];
  /** CSV rows for onlyOnDashboard, matching the uploaded export column order. */
  onlyOnDashboardCsv: string;
  sheetCsvHeader: string[];
  differing: OffboardingRosterCompareDifferingRow[];
};

const DEFAULT_SHEET_CSV_HEADER = [
  "Name",
  "Email",
  "Conclusion",
  "Source",
  "Notes",
  "Relevant Task IDs",
  "Status",
];

function compareSnapshotToSheetRow(
  snapshot: OffboardingRosterCompareSnapshot,
): OffboardingRosterSheetRow {
  return {
    name: snapshot.name,
    email: snapshot.email,
    conclusion: snapshot.conclusion,
    source: snapshot.source,
    notes: snapshot.notes,
    relevantTaskIds: snapshot.relevantTaskIds,
    status: snapshot.workflowStatus,
  };
}

/** Format dashboard-only users as CSV rows for pasting into the sheet export. */
export function formatCompareSnapshotsAsSheetCsv(
  snapshots: OffboardingRosterCompareSnapshot[],
  exportCsvContent?: string,
): { header: string[]; csv: string } {
  const exportParsed = exportCsvContent?.trim()
    ? parseOffboardingRosterCsv(exportCsvContent)
    : null;
  const header =
    exportParsed && exportParsed.header.length > 0
      ? exportParsed.header
      : [...DEFAULT_SHEET_CSV_HEADER];

  if (snapshots.length === 0) {
    return { header, csv: "" };
  }

  const csv = serializeOffboardingRosterCsv({
    header,
    headerKeys: exportParsed?.headerKeys ?? [],
    rows: snapshots.map(compareSnapshotToSheetRow),
  });

  return { header, csv };
}

function findSavedStatusForRow(
  statusByUserKey: Record<string, OffboardingReviewUserStatusRecord>,
  input: { userId: string | null; csvEmail: string | null },
): OffboardingReviewUserStatusRecord | null {
  if (input.userId?.trim()) {
    const record = statusByUserKey[`id:${input.userId.trim().toLowerCase()}`];
    if (record) return record;
  }
  if (input.csvEmail?.trim()) {
    const record = statusByUserKey[`email:${input.csvEmail.trim().toLowerCase()}`];
    if (record) return record;
  }
  return null;
}

function sheetRowToSnapshot(
  row: OffboardingRosterSheetRow,
  input: {
    userId: string | null;
    workflowStatus: OffboardingReviewWorkflowStatus | null;
    addedManually: boolean;
  },
): OffboardingRosterCompareSnapshot {
  return {
    email: row.email,
    name: row.name,
    conclusion: row.conclusion,
    source: row.source,
    notes: row.notes,
    relevantTaskIds: row.relevantTaskIds,
    workflowStatus: input.workflowStatus,
    userId: input.userId,
    addedManually: input.addedManually,
  };
}

function exportRowForCompare(row: OffboardingRosterSheetRow): OffboardingRosterSheetRow {
  return {
    ...row,
    status: row.status,
  };
}

function dashboardRowForCompare(snapshot: OffboardingRosterCompareSnapshot): OffboardingRosterSheetRow {
  return {
    name: snapshot.name,
    email: snapshot.email,
    conclusion: snapshot.conclusion,
    source: snapshot.source,
    notes: snapshot.notes,
    relevantTaskIds: snapshot.relevantTaskIds,
    status: snapshot.workflowStatus,
  };
}

export function loadOffboardingDashboardRosterSnapshot(
  roster: OffboardingReviewRoster = "task_writers",
): Map<string, OffboardingRosterCompareSnapshot> {
  const byKey = new Map<string, OffboardingRosterCompareSnapshot>();
  const csvPath = getOffboardingReviewCsvAbsolutePath(roster);
  const csvContent = existsSync(csvPath) ? readFileSync(csvPath, "utf8") : "";
  const parsed = csvContent.trim() ? parseOffboardingRosterCsv(csvContent) : { rows: [] };

  const statusByUserKey = loadOffboardingReviewUserStatuses(roster);
  const notesByUserKey = loadOffboardingReviewUserNotes(roster);
  const profiles = loadUserLookupProfiles();
  const profileByEmail = new Map(
    profiles
      .filter((p) => p.email)
      .map((p) => [p.email!.toLowerCase(), p] as const),
  );

  for (const [idx, row] of parsed.rows.entries()) {
    const key = rosterRowMatchKey(row);
    if (!key) continue;
    const profile = row.email ? profileByEmail.get(row.email) : undefined;
    const userId = profile?.id ?? null;
    const statusKey = offboardingUserStatusStorageKey({
      userId,
      csvEmail: row.email,
      rowId: `offboarding-csv-${roster}-${idx + 1}`,
    });
    const notesOverride = notesByUserKey[statusKey];
    const notes = notesOverride !== undefined ? notesOverride : row.notes;
    const saved = findSavedStatusForRow(statusByUserKey, { userId, csvEmail: row.email });
    const workflowStatus = resolveOffboardingReviewWorkflowStatus({
      savedStatus: saved?.status ?? null,
      conclusion: row.conclusion,
      source: row.source,
      notes,
    });
    byKey.set(
      key,
      sheetRowToSnapshot(row, { userId, workflowStatus, addedManually: false }),
    );
  }

  for (const [idx, entry] of loadOffboardingReviewAddedUsers(roster).entries()) {
    const profile = profiles.find(
      (p) => p.id.toLowerCase() === entry.userId.toLowerCase(),
    );
    const email = entry.email ?? profile?.email?.toLowerCase() ?? null;
    const row: OffboardingRosterSheetRow = {
      name: entry.displayName,
      email,
      conclusion: null,
      source: "Manual",
      notes: entry.notes,
      relevantTaskIds: [],
      status: null,
    };
    const key = rosterRowMatchKey(row);
    if (!key || byKey.has(key)) continue;
    const userId = profile?.id ?? entry.userId;
    const statusKey = offboardingUserStatusStorageKey({
      userId,
      csvEmail: email,
      rowId: `offboarding-manual-${roster}-${idx + 1}-${userId}`,
    });
    const notesOverride = notesByUserKey[statusKey];
    const notes = notesOverride !== undefined ? notesOverride : row.notes;
    const saved = findSavedStatusForRow(statusByUserKey, { userId, csvEmail: email });
    const workflowStatus = resolveOffboardingReviewWorkflowStatus({
      savedStatus: saved?.status ?? null,
      conclusion: row.conclusion,
      source: row.source,
      notes,
    });
    byKey.set(
      key,
      sheetRowToSnapshot(row, { userId, workflowStatus, addedManually: true }),
    );
  }

  return byKey;
}

export function compareOffboardingRosterExport(input: {
  roster?: OffboardingReviewRoster;
  exportCsvContent: string;
  /** Test hook: skip loading dashboard from disk. */
  dashboardSnapshot?: Map<string, OffboardingRosterCompareSnapshot>;
}): OffboardingRosterCompareResult {
  const roster = input.roster ?? "task_writers";
  const exportParsed = parseOffboardingRosterCsv(input.exportCsvContent);
  const dashboardByKey =
    input.dashboardSnapshot ?? loadOffboardingDashboardRosterSnapshot(roster);

  const exportByKey = new Map<string, OffboardingRosterSheetRow>();
  for (const row of exportParsed.rows) {
    const key = rosterRowMatchKey(row);
    if (key) exportByKey.set(key, row);
  }

  const missingFromDashboard: OffboardingRosterCompareSnapshot[] = [];
  const onlyOnDashboard: OffboardingRosterCompareSnapshot[] = [];
  const differing: OffboardingRosterCompareDifferingRow[] = [];
  let matchedCount = 0;
  let inSyncCount = 0;

  for (const [key, exportRow] of exportByKey) {
    const dashboard = dashboardByKey.get(key);
    if (!dashboard) {
      missingFromDashboard.push(
        sheetRowToSnapshot(exportRow, {
          userId: null,
          workflowStatus: exportRow.status,
          addedManually: false,
        }),
      );
      continue;
    }
    matchedCount += 1;
    const changes = rosterFieldChanges(
      dashboardRowForCompare(dashboard),
      exportRowForCompare(exportRow),
    );
    if (changes.length === 0) {
      inSyncCount += 1;
    } else {
      differing.push({
        email: dashboard.email ?? exportRow.email,
        name: dashboard.name ?? exportRow.name,
        userId: dashboard.userId,
        addedManually: dashboard.addedManually,
        changes: changes.map((change) => ({
          ...change,
          from:
            change.field === "status" && change.from
              ? offboardingReviewWorkflowStatusLabel(
                  change.from as OffboardingReviewWorkflowStatus,
                )
              : change.from,
          to:
            change.field === "status" && change.to
              ? offboardingReviewWorkflowStatusLabel(
                  change.to as OffboardingReviewWorkflowStatus,
                )
              : change.to,
        })),
      });
    }
  }

  for (const [key, dashboard] of dashboardByKey) {
    if (!exportByKey.has(key)) {
      onlyOnDashboard.push(dashboard);
    }
  }

  const { header: sheetCsvHeader, csv: onlyOnDashboardCsv } = formatCompareSnapshotsAsSheetCsv(
    onlyOnDashboard,
    input.exportCsvContent,
  );

  return {
    roster,
    dashboardRowCount: dashboardByKey.size,
    exportRowCount: exportByKey.size,
    matchedCount,
    inSyncCount,
    missingFromDashboard,
    onlyOnDashboard,
    onlyOnDashboardCsv,
    sheetCsvHeader,
    differing,
  };
}
