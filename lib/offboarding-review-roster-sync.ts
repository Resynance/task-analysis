import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseCsvToRows, normalizeCsvHeader } from "@/lib/dataset/csv-rfc4180";
import {
  getOffboardingReviewCsvAbsolutePath,
  getOffboardingReviewUserStatusesAbsolutePath,
  type OffboardingReviewRoster,
} from "@/lib/offboarding-review-roster";
import {
  loadOffboardingReviewUserStatuses,
  offboardingUserStatusStorageKey,
} from "@/lib/offboarding-review-user-statuses";
import {
  isOffboardingReviewWorkflowStatus,
  nextOffboardingUserStatusRecord,
  type OffboardingReviewUserStatusRecord,
  type OffboardingReviewWorkflowStatus,
} from "@/lib/offboarding-review-workflow-status";
import type {
  OffboardingRosterSyncCsvUpdate,
  OffboardingRosterSyncFieldChange,
  OffboardingRosterSyncPlan,
  OffboardingRosterSyncSourceKind,
  OffboardingRosterSyncStatusPolicy,
  OffboardingRosterSyncStatusUpdate,
} from "@/lib/offboarding-review-roster-sync-shared";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

export type { OffboardingRosterSyncPlan, OffboardingRosterSyncStatusPolicy } from "@/lib/offboarding-review-roster-sync-shared";

export type OffboardingRosterSheetRow = {
  name: string | null;
  email: string | null;
  conclusion: string | null;
  source: string | null;
  notes: string | null;
  relevantTaskIds: string[];
  status: OffboardingReviewWorkflowStatus | null;
};

export type ParsedOffboardingRosterCsv = {
  header: string[];
  headerKeys: string[];
  rows: OffboardingRosterSheetRow[];
};

const DEFAULT_CSV_HEADER = [
  "Name",
  "Email",
  "Conclusion",
  "Source",
  "Notes",
  "Relevant Task IDs",
  "Status",
];

function normalizeKey(raw: string): string {
  return normalizeCsvHeader(raw.replace(/^\uFEFF/, "")).replace(/[^a-z0-9_]/g, "_");
}

function normalizeCsvValue(raw: string | undefined): string | null {
  const v = (raw ?? "").trim();
  return v.length > 0 ? v : null;
}

function splitTaskIds(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,;\n]+/g)
    .map((part) => part.trim())
    .filter((part) => part.startsWith("task_") || /\/tasks\//.test(part));
}

function joinTaskIds(ids: string[]): string {
  return ids.join(", ");
}

const STATUS_LABEL_TO_VALUE: Record<string, OffboardingReviewWorkflowStatus> = {
  pending: "pending",
  thread_created: "thread_created",
  threadcreated: "thread_created",
  monitoring: "monitoring",
  boot: "boot",
  cleared: "cleared",
};

export function parseSheetWorkflowStatus(
  raw: string | null | undefined,
): OffboardingReviewWorkflowStatus | null {
  if (!raw?.trim()) return null;
  const compact = raw.trim().toLowerCase().replace(/\s+/g, "_");
  if (isOffboardingReviewWorkflowStatus(compact)) return compact;
  const labelKey = raw.trim().toLowerCase().replace(/\s+/g, "");
  return STATUS_LABEL_TO_VALUE[labelKey] ?? STATUS_LABEL_TO_VALUE[compact] ?? null;
}

export function parseOffboardingRosterCsv(content: string): ParsedOffboardingRosterCsv {
  const rows = parseCsvToRows(content);
  const nonEmptyRows = rows.filter((row) => row.some((cell) => cell.trim().length > 0));
  if (nonEmptyRows.length === 0) {
    return { header: [...DEFAULT_CSV_HEADER], headerKeys: DEFAULT_CSV_HEADER.map(normalizeKey), rows: [] };
  }

  const header = nonEmptyRows[0]!.map((cell) => cell.trim());
  const headerKeys = header.map(normalizeKey);
  const nameIndex = headerKeys.findIndex((h) => h === "name");
  const emailIndex = headerKeys.findIndex((h) => h === "email");
  const conclusionIndex = headerKeys.findIndex((h) => h === "conclusion");
  const sourceIndex = headerKeys.findIndex((h) => h === "source");
  const notesIndex = headerKeys.findIndex((h) => h === "notes");
  const taskIdsIndex = headerKeys.findIndex(
    (h) => h === "relevant_task_ids" || h === "relevant_task_id",
  );
  const statusIndex = headerKeys.findIndex(
    (h) => h === "status" || h === "dashboard_status" || h === "workflow_status",
  );

  const parsedRows: OffboardingRosterSheetRow[] = [];
  for (const row of nonEmptyRows.slice(1)) {
    const csvName = nameIndex >= 0 ? normalizeCsvValue(row[nameIndex]) : null;
    const csvEmail =
      emailIndex >= 0 ? normalizeCsvValue(row[emailIndex])?.toLowerCase() ?? null : null;
    if (!csvName && !csvEmail) continue;
    parsedRows.push({
      name: csvName,
      email: csvEmail,
      conclusion: conclusionIndex >= 0 ? normalizeCsvValue(row[conclusionIndex]) : null,
      source: sourceIndex >= 0 ? normalizeCsvValue(row[sourceIndex]) : null,
      notes: notesIndex >= 0 ? normalizeCsvValue(row[notesIndex]) : null,
      relevantTaskIds:
        taskIdsIndex >= 0 ? splitTaskIds(normalizeCsvValue(row[taskIdsIndex])) : [],
      status:
        statusIndex >= 0 ? parseSheetWorkflowStatus(normalizeCsvValue(row[statusIndex])) : null,
    });
  }

  return { header, headerKeys, rows: parsedRows };
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeOffboardingRosterCsv(parsed: ParsedOffboardingRosterCsv): string {
  const header = parsed.header.length > 0 ? parsed.header : [...DEFAULT_CSV_HEADER];
  const headerKeys = header.map(normalizeKey);
  const nameIndex = headerKeys.findIndex((h) => h === "name");
  const emailIndex = headerKeys.findIndex((h) => h === "email");
  const conclusionIndex = headerKeys.findIndex((h) => h === "conclusion");
  const sourceIndex = headerKeys.findIndex((h) => h === "source");
  const notesIndex = headerKeys.findIndex((h) => h === "notes");
  const taskIdsIndex = headerKeys.findIndex(
    (h) => h === "relevant_task_ids" || h === "relevant_task_id",
  );
  const statusIndex = headerKeys.findIndex(
    (h) => h === "status" || h === "dashboard_status" || h === "workflow_status",
  );

  const dataRows: string[][] = [];
  for (const row of parsed.rows) {
    const cells = header.map(() => "");
    if (nameIndex >= 0) cells[nameIndex] = row.name ?? "";
    if (emailIndex >= 0) cells[emailIndex] = row.email ?? "";
    if (conclusionIndex >= 0) cells[conclusionIndex] = row.conclusion ?? "";
    if (sourceIndex >= 0) cells[sourceIndex] = row.source ?? "";
    if (notesIndex >= 0) cells[notesIndex] = row.notes ?? "";
    if (taskIdsIndex >= 0) cells[taskIdsIndex] = joinTaskIds(row.relevantTaskIds);
    if (statusIndex >= 0) {
      cells[statusIndex] = row.status
        ? row.status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
        : "";
    }
    dataRows.push(cells);
  }

  const lines = [header.map(escapeCsvCell).join(",")];
  for (const row of dataRows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return `${lines.join("\n")}\n`;
}

export function rosterRowMatchKey(row: OffboardingRosterSheetRow): string | null {
  if (row.email?.trim()) return `email:${row.email.trim().toLowerCase()}`;
  if (row.name?.trim()) return `name:${row.name.trim().toLowerCase()}`;
  return null;
}

function mergeSheetRow(
  existing: OffboardingRosterSheetRow,
  incoming: OffboardingRosterSheetRow,
): OffboardingRosterSheetRow {
  return {
    name: incoming.name ?? existing.name,
    email: incoming.email ?? existing.email,
    conclusion: incoming.conclusion ?? existing.conclusion,
    source: incoming.source ?? existing.source,
    notes: incoming.notes ?? existing.notes,
    relevantTaskIds:
      incoming.relevantTaskIds.length > 0 ? incoming.relevantTaskIds : existing.relevantTaskIds,
    status: incoming.status ?? existing.status,
  };
}

export function rosterFieldChanges(
  before: OffboardingRosterSheetRow,
  after: OffboardingRosterSheetRow,
): OffboardingRosterSyncFieldChange[] {
  const changes: OffboardingRosterSyncFieldChange[] = [];
  const pairs: Array<[string, string | null, string | null]> = [
    ["name", before.name, after.name],
    ["conclusion", before.conclusion, after.conclusion],
    ["source", before.source, after.source],
    ["notes", before.notes, after.notes],
    [
      "relevant_task_ids",
      joinTaskIds(before.relevantTaskIds) || null,
      joinTaskIds(after.relevantTaskIds) || null,
    ],
    ["status", before.status, after.status],
  ];
  for (const [field, from, to] of pairs) {
    if (from !== to) changes.push({ field, from, to });
  }
  return changes;
}

function findSavedStatusForRow(
  statusByUserKey: Record<string, OffboardingReviewUserStatusRecord>,
  input: { userId: string | null; csvEmail: string | null },
): { userKey: string; record: OffboardingReviewUserStatusRecord } | null {
  if (input.userId?.trim()) {
    const idKey = `id:${input.userId.trim().toLowerCase()}`;
    const record = statusByUserKey[idKey];
    if (record) return { userKey: idKey, record };
  }
  if (input.csvEmail?.trim()) {
    const emailKey = `email:${input.csvEmail.trim().toLowerCase()}`;
    const record = statusByUserKey[emailKey];
    if (record) return { userKey: emailKey, record };
  }
  return null;
}

function resolveStatusForSync(input: {
  policy: OffboardingRosterSyncStatusPolicy;
  sheetStatus: OffboardingReviewWorkflowStatus | null;
  savedRecord: OffboardingReviewUserStatusRecord | null;
}): { next: OffboardingReviewWorkflowStatus | null; skipped: boolean } {
  if (!input.sheetStatus) return { next: null, skipped: false };
  if (input.policy === "dashboard_wins") {
    return { next: null, skipped: true };
  }
  if (input.policy === "fill_missing" && input.savedRecord?.status) {
    return { next: null, skipped: true };
  }
  if (input.policy === "fill_missing" || input.policy === "sheet_wins") {
    if (input.savedRecord?.status === input.sheetStatus) {
      return { next: null, skipped: false };
    }
    return { next: input.sheetStatus, skipped: false };
  }
  return { next: null, skipped: true };
}

export function planOffboardingRosterSync(input: {
  roster?: OffboardingReviewRoster;
  sourceContent: string;
  sourceKind: OffboardingRosterSyncSourceKind;
  sourceLabel: string;
  statusPolicy?: OffboardingRosterSyncStatusPolicy;
  applied?: boolean;
  /** Test hook: override on-disk local CSV content. */
  localCsvContent?: string;
}): OffboardingRosterSyncPlan {
  const roster = input.roster ?? "task_writers";
  const statusPolicy = input.statusPolicy ?? "fill_missing";
  const localCsvPath = getOffboardingReviewCsvAbsolutePath(roster);
  const localCsvExists =
    input.localCsvContent !== undefined ? input.localCsvContent.trim().length > 0 : existsSync(localCsvPath);
  const localContent =
    input.localCsvContent !== undefined
      ? input.localCsvContent
      : localCsvExists
        ? readFileSync(localCsvPath, "utf8")
        : "";
  const sourceParsed = parseOffboardingRosterCsv(input.sourceContent);
  const localParsed = localContent.trim() ? parseOffboardingRosterCsv(localContent) : null;

  const mergedByKey = new Map<string, OffboardingRosterSheetRow>();
  if (localParsed) {
    for (const row of localParsed.rows) {
      const key = rosterRowMatchKey(row);
      if (key) mergedByKey.set(key, row);
    }
  }

  const addedToCsv: OffboardingRosterSyncPlan["addedToCsv"] = [];
  const updatedInCsv: OffboardingRosterSyncCsvUpdate[] = [];
  let unchangedCsvRows = 0;

  for (const incoming of sourceParsed.rows) {
    const key = rosterRowMatchKey(incoming);
    if (!key) continue;
    const existing = mergedByKey.get(key);
    if (!existing) {
      mergedByKey.set(key, incoming);
      if (incoming.email) {
        addedToCsv.push({ email: incoming.email, name: incoming.name });
      }
      continue;
    }
    const merged = mergeSheetRow(existing, incoming);
    const changes = rosterFieldChanges(existing, merged);
    if (changes.length === 0) {
      unchangedCsvRows += 1;
    } else if (incoming.email) {
      updatedInCsv.push({
        email: incoming.email,
        name: merged.name,
        changes,
      });
    }
    mergedByKey.set(key, merged);
  }

  const profiles = loadUserLookupProfiles();
  const profileByEmail = new Map(
    profiles
      .filter((p) => p.email)
      .map((p) => [p.email!.toLowerCase(), p] as const),
  );
  const statusByUserKey = loadOffboardingReviewUserStatuses(roster);
  const statusUpdates: OffboardingRosterSyncStatusUpdate[] = [];
  let statusSkipped = 0;

  for (const row of mergedByKey.values()) {
    if (!row.status) continue;
    const profile = row.email ? profileByEmail.get(row.email) : undefined;
    const userId = profile?.id ?? null;
    const saved = findSavedStatusForRow(statusByUserKey, {
      userId,
      csvEmail: row.email,
    });
    const userKey =
      saved?.userKey ??
      offboardingUserStatusStorageKey({
        userId,
        csvEmail: row.email,
        rowId: `offboarding-sync-${roster}-${row.email ?? row.name ?? "unknown"}`,
      });
    const savedRecord = saved?.record ?? null;
    const resolved = resolveStatusForSync({
      policy: statusPolicy,
      sheetStatus: row.status,
      savedRecord,
    });
    if (resolved.skipped) {
      statusSkipped += 1;
      continue;
    }
    if (!resolved.next || savedRecord?.status === resolved.next) continue;
    statusUpdates.push({
      userKey,
      email: row.email,
      name: row.name,
      from: savedRecord?.status ?? null,
      to: resolved.next,
    });
  }

  return {
    roster,
    sourceKind: input.sourceKind,
    sourceLabel: input.sourceLabel,
    localCsvPath,
    localCsvExists,
    statusPolicy,
    sourceRowCount: sourceParsed.rows.length,
    localCsvRowCount: localParsed?.rows.length ?? 0,
    addedToCsv,
    updatedInCsv,
    unchangedCsvRows,
    statusUpdates,
    statusSkipped,
    applied: input.applied ?? false,
  };
}

export async function applyOffboardingRosterSync(input: {
  roster?: OffboardingReviewRoster;
  sourceContent: string;
  sourceKind: OffboardingRosterSyncSourceKind;
  sourceLabel: string;
  statusPolicy?: OffboardingRosterSyncStatusPolicy;
}): Promise<OffboardingRosterSyncPlan> {
  const roster = input.roster ?? "task_writers";
  const plan = planOffboardingRosterSync({ ...input, applied: false });
  const sourceParsed = parseOffboardingRosterCsv(input.sourceContent);
  const localCsvPath = getOffboardingReviewCsvAbsolutePath(roster);
  const localContent = existsSync(localCsvPath) ? readFileSync(localCsvPath, "utf8") : "";
  const localParsed = localContent.trim()
    ? parseOffboardingRosterCsv(localContent)
    : { header: sourceParsed.header, headerKeys: sourceParsed.headerKeys, rows: [] };

  const mergedByKey = new Map<string, OffboardingRosterSheetRow>();
  for (const row of localParsed.rows) {
    const key = rosterRowMatchKey(row);
    if (key) mergedByKey.set(key, row);
  }
  for (const incoming of sourceParsed.rows) {
    const key = rosterRowMatchKey(incoming);
    if (!key) continue;
    const existing = mergedByKey.get(key);
    mergedByKey.set(key, existing ? mergeSheetRow(existing, incoming) : incoming);
  }

  const mergedParsed: ParsedOffboardingRosterCsv = {
    header: localParsed.header.length > 0 ? localParsed.header : sourceParsed.header,
    headerKeys: localParsed.headerKeys.length > 0 ? localParsed.headerKeys : sourceParsed.headerKeys,
    rows: [...mergedByKey.values()],
  };

  await mkdir(path.dirname(localCsvPath), { recursive: true });
  await writeFile(localCsvPath, serializeOffboardingRosterCsv(mergedParsed), "utf8");

  if (plan.statusUpdates.length > 0) {
    const statusesPath = getOffboardingReviewUserStatusesAbsolutePath(roster);
    const file = existsSync(statusesPath)
      ? (JSON.parse(readFileSync(statusesPath, "utf8")) as {
          updatedAtIso?: string;
          byUserKey?: Record<string, OffboardingReviewUserStatusRecord>;
        })
      : { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
    const byUserKey = file.byUserKey ?? {};

    for (const update of plan.statusUpdates) {
      const previous = byUserKey[update.userKey] ?? null;
      byUserKey[update.userKey] = nextOffboardingUserStatusRecord(previous, update.to);
    }

    const out = {
      updatedAtIso: new Date().toISOString(),
      byUserKey,
    };
    await mkdir(path.dirname(statusesPath), { recursive: true });
    await writeFile(statusesPath, `${JSON.stringify(out, null, 2)}\n`, "utf8");
  }

  return { ...plan, applied: true };
}
