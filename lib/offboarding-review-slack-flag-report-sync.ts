import "server-only";

import type { OffboardingSlackFlagReportEntry } from "@/lib/offboarding-review-slack-flag-report-types";
import type { OffboardingSlackFlagReport } from "@/lib/offboarding-review-slack-flag-report-types";
import type { OffboardingSlackFlagReportUserInput } from "@/lib/offboarding-review-slack-flag-report-types";
import {
  lookupOffboardingSlackThreadForUser,
} from "@/lib/offboarding-review-slack-lookup";
import { upsertOffboardingResultSnapshot } from "@/lib/offboarding-review";
import type { OffboardingReviewRoster } from "@/lib/offboarding-review-roster";
import type { OffboardingReviewSlackThreadSnapshot } from "@/lib/offboarding-review-shared";
import { promoteOffboardingStatusToThreadCreatedIfNeeded } from "@/lib/offboarding-review-user-statuses";
import type { OffboardingReviewUserStatusRecord } from "@/lib/offboarding-review-workflow-status";
import { emptyOffboardingSlackReactionFlagSummary } from "@/lib/offboarding-review-slack-reaction-flags";

export function listOffboardingSlackFlagReportEntries(
  report: OffboardingSlackFlagReport,
): OffboardingSlackFlagReportEntry[] {
  return Object.values(report.categories).flat();
}

export function offboardingSlackThreadSnapshotFromFlagReportEntry(
  entry: OffboardingSlackFlagReportEntry,
  checkedAtIso: string,
): OffboardingReviewSlackThreadSnapshot {
  return {
    status: "found",
    checkedAtIso,
    threadUrl: entry.thread.threadUrl,
    threadTs: entry.thread.threadTs,
    threadCreatedAtIso: entry.threadCreatedAtIso,
    previewText: entry.thread.previewText,
    matchCount: 1,
    reactionFlags: entry.thread.flags,
    error: null,
  };
}

function normalizeEmail(email: string | null | undefined): string | null {
  const value = email?.trim().toLowerCase();
  return value || null;
}

function findFlagReportEntryForDashboardUser(
  user: OffboardingSlackFlagReportUserInput,
  entries: OffboardingSlackFlagReportEntry[],
  claimedRowIds: Set<string>,
): OffboardingSlackFlagReportEntry | null {
  const byRowId = entries.find(
    (entry) =>
      entry.dashboardRowId === user.id && !claimedRowIds.has(user.id),
  );
  if (byRowId) return byRowId;

  const userId = user.userId?.trim() || null;
  if (userId) {
    const byUserId = entries.find(
      (entry) =>
        entry.userId?.trim() === userId &&
        (!entry.dashboardRowId || entry.dashboardRowId === user.id),
    );
    if (byUserId) return byUserId;
  }

  const email = normalizeEmail(user.csvEmail);
  if (email) {
    const byEmail = entries.find(
      (entry) =>
        normalizeEmail(entry.email) === email &&
        (!entry.dashboardRowId || entry.dashboardRowId === user.id),
    );
    if (byEmail) return byEmail;
  }

  return null;
}

function notFoundSlackThreadSnapshot(
  checkedAtIso: string,
): OffboardingReviewSlackThreadSnapshot {
  return {
    status: "not_found",
    checkedAtIso,
    threadUrl: null,
    threadTs: null,
    threadCreatedAtIso: null,
    previewText: null,
    matchCount: 0,
    reactionFlags: emptyOffboardingSlackReactionFlagSummary(),
    error: null,
  };
}

async function saveDashboardSlackThreadSnapshot(
  user: OffboardingSlackFlagReportUserInput,
  snapshot: OffboardingReviewSlackThreadSnapshot,
): Promise<void> {
  if (!user.userId && !user.csvEmail) return;
  await upsertOffboardingResultSnapshot(
    { userId: user.userId, email: user.csvEmail },
    (previous) => ({ ...previous, slackThread: snapshot }),
  );
}

async function maybePromoteDashboardWorkflowStatus(
  user: OffboardingSlackFlagReportUserInput,
  snapshot: OffboardingReviewSlackThreadSnapshot,
  roster: OffboardingReviewRoster,
): Promise<OffboardingReviewUserStatusRecord | null> {
  if (!user.workflowStatus) return null;
  return promoteOffboardingStatusToThreadCreatedIfNeeded({
    roster,
    userId: user.userId,
    csvEmail: user.csvEmail,
    rowId: user.id,
    workflowStatus: user.workflowStatus,
    slackThread: snapshot,
  });
}

/**
 * Persist Slack thread flags/status from a flag report onto dashboard users,
 * falling back to per-user archive lookup when no report entry matches.
 */
export async function syncOffboardingDashboardSlackThreadsFromFlagReport(input: {
  report: OffboardingSlackFlagReport;
  dashboardUsers: OffboardingSlackFlagReportUserInput[];
  checkedAtIso?: string;
  roster?: OffboardingReviewRoster;
}): Promise<{
  snapshotsByDashboardRowId: Record<string, OffboardingReviewSlackThreadSnapshot>;
  statusUpdatesByDashboardRowId: Record<string, OffboardingReviewUserStatusRecord>;
}> {
  const checkedAtIso = input.checkedAtIso ?? input.report.generatedAtIso;
  const entries = listOffboardingSlackFlagReportEntries(input.report);
  const entriesByThreadTs = new Map(
    entries.map((entry) => [entry.threadTs, entry] as const),
  );
  const roster = input.roster ?? "task_writers";
  const claimedRowIds = new Set<string>();
  const snapshotsByDashboardRowId: Record<string, OffboardingReviewSlackThreadSnapshot> =
    {};
  const statusUpdatesByDashboardRowId: Record<
    string,
    OffboardingReviewUserStatusRecord
  > = {};

  for (const user of input.dashboardUsers) {
    let entry = findFlagReportEntryForDashboardUser(
      user,
      entries,
      claimedRowIds,
    );

    if (!entry) {
      const lookup = await lookupOffboardingSlackThreadForUser({
        userId: user.userId,
        email: user.csvEmail,
        matchedDisplayName: user.matchedDisplayName,
        csvName: user.csvName,
        csvEmail: user.csvEmail,
      });
      if (lookup.status === "found" && lookup.threadTs) {
        entry = entriesByThreadTs.get(lookup.threadTs) ?? null;
      }
      if (!entry) {
        const snapshot =
          lookup.status === "found"
            ? lookup
            : lookup.status === "failed"
              ? lookup
              : notFoundSlackThreadSnapshot(checkedAtIso);
        snapshotsByDashboardRowId[user.id] = snapshot;
        await saveDashboardSlackThreadSnapshot(user, snapshot);
        const promoted = await maybePromoteDashboardWorkflowStatus(
          user,
          snapshot,
          roster,
        );
        if (promoted) statusUpdatesByDashboardRowId[user.id] = promoted;
        continue;
      }
    }

    const snapshot = offboardingSlackThreadSnapshotFromFlagReportEntry(
      entry,
      checkedAtIso,
    );
    snapshotsByDashboardRowId[user.id] = snapshot;
    claimedRowIds.add(user.id);
    await saveDashboardSlackThreadSnapshot(user, snapshot);
    const promoted = await maybePromoteDashboardWorkflowStatus(
      user,
      snapshot,
      roster,
    );
    if (promoted) statusUpdatesByDashboardRowId[user.id] = promoted;
  }

  return { snapshotsByDashboardRowId, statusUpdatesByDashboardRowId };
}
