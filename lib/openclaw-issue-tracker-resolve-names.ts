import "server-only";

import { existsSync } from "node:fs";
import {
  loadSlackUserDisplayNamesEnriched,
  resolveSlackUserReference,
} from "@/lib/mentorship-slack-users";
import type {
  OpenclawIssueTrackerRunReport,
  OpenclawTrackedIssue,
} from "@/lib/openclaw-issue-tracker-types";
import { openOpenclawIssueTrackerDb } from "@/lib/openclaw-issue-tracker-slackdump";

export function resolveOpenclawIssueReporterNames(
  issues: OpenclawTrackedIssue[],
  slackDisplayNames: Map<string, string>,
): OpenclawTrackedIssue[] {
  return issues.map((issue) => {
    if (!issue.reportedBy?.trim()) return issue;
    return {
      ...issue,
      reportedBy: resolveSlackUserReference(issue.reportedBy, slackDisplayNames),
    };
  });
}

export function enrichOpenclawIssueTrackerReport(
  report: OpenclawIssueTrackerRunReport,
): OpenclawIssueTrackerRunReport {
  const sqlitePath = report.sqlitePath?.trim();
  if (!sqlitePath || !existsSync(sqlitePath)) {
    return report;
  }

  const db = openOpenclawIssueTrackerDb(sqlitePath);
  try {
    const slackDisplayNames = loadSlackUserDisplayNamesEnriched(
      db,
      report.channelId,
    );
    return {
      ...report,
      issues: resolveOpenclawIssueReporterNames(report.issues, slackDisplayNames),
    };
  } finally {
    db.close();
  }
}
