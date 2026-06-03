import { csvEscape } from "@/lib/csv-export";
import type { OpenclawTrackedIssue } from "@/lib/openclaw-issue-tracker-types";

const HEADERS = [
  "id",
  "title",
  "description",
  "status",
  "reported_at",
  "last_updated_at",
  "reported_by",
  "notes",
  "source_message_ts",
  "manual_origin",
  "status_locked",
] as const;

function boolCell(value: boolean | undefined): string {
  return value ? "yes" : "no";
}

export function openclawIssuesToCsv(issues: OpenclawTrackedIssue[]): string {
  const lines = [
    HEADERS.join(","),
    ...issues.map((issue) =>
      [
        csvEscape(issue.id),
        csvEscape(issue.title),
        csvEscape(issue.description),
        csvEscape(issue.status),
        csvEscape(issue.reportedAtIso),
        csvEscape(issue.lastUpdatedAtIso),
        csvEscape(issue.reportedBy),
        csvEscape(issue.notes),
        csvEscape(issue.sourceMessageTs.join(";")),
        csvEscape(boolCell(issue.manualOrigin)),
        csvEscape(boolCell(issue.statusLocked)),
      ].join(","),
    ),
  ];
  return `${lines.join("\n")}\n`;
}

export function openclawIssueTrackerExportFilename(date = new Date()): string {
  return `openclaw-issue-tracker-${date.toISOString().slice(0, 10)}.csv`;
}
