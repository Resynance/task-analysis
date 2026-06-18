import "server-only";

import type { OffboardingSlackThreadAnalysis } from "@/lib/offboarding-review-slack-thread-analysis";
import {
  analyzeOffboardingSlackThreadsFromArchive,
  type OffboardingSlackFlagReportThreadInput,
} from "@/lib/offboarding-review-slack-flag-report";
import type { OffboardingSlackNoReactionCsvRow } from "@/lib/offboarding-review-slack-no-reaction-csv";
import type { OffboardingSlackFlagReportUserInput } from "@/lib/offboarding-review-slack-flag-report-types";
import { fetchOffboardingReviewSlackArchive } from "@/lib/offboarding-review-slackdump";

export function offboardingSlackThreadHasNoReactionFlags(
  analysis: OffboardingSlackThreadAnalysis,
): boolean {
  return analysis.flags.flags.length === 0;
}

function rowFromThread(
  thread: OffboardingSlackFlagReportThreadInput,
): OffboardingSlackNoReactionCsvRow {
  return {
    displayName: thread.displayName,
    email: thread.email,
    threadUrl: thread.analysis.threadUrl,
  };
}

function sortNoReactionRows(
  rows: OffboardingSlackNoReactionCsvRow[],
): OffboardingSlackNoReactionCsvRow[] {
  return [...rows].sort((a, b) =>
    a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }),
  );
}

export async function runOffboardingSlackNoReactionReport(input: {
  dashboardUsers?: OffboardingSlackFlagReportUserInput[];
  refreshArchive?: boolean;
  now?: Date;
}): Promise<{
  generatedAtIso: string;
  rows: OffboardingSlackNoReactionCsvRow[];
  totalThreads: number;
  noReactionThreadCount: number;
  excludedOrgDiscussionThreads: number;
  archivePath: string;
  archiveUpdatedAtIso: string | null;
  refreshedArchive: boolean;
}> {
  let refreshedArchive = false;
  let archivePath: string | undefined;

  if (input.refreshArchive !== false) {
    const fetched = await fetchOffboardingReviewSlackArchive();
    archivePath = fetched.sqlitePath;
    refreshedArchive = true;
  }

  const analyzed = await analyzeOffboardingSlackThreadsFromArchive({
    dashboardUsers: input.dashboardUsers,
    sqlitePath: archivePath,
  });

  const rows = sortNoReactionRows(
    analyzed.threads
      .filter((thread) => offboardingSlackThreadHasNoReactionFlags(thread.analysis))
      .map(rowFromThread),
  );

  const generatedAtIso = (input.now ?? new Date()).toISOString();

  return {
    generatedAtIso,
    rows,
    totalThreads: analyzed.threads.length,
    noReactionThreadCount: rows.length,
    excludedOrgDiscussionThreads: analyzed.excludedOrgDiscussionThreads,
    archivePath: analyzed.archivePath,
    archiveUpdatedAtIso: analyzed.archiveUpdatedAtIso,
    refreshedArchive,
  };
}
