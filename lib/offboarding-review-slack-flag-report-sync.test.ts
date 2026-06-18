import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OffboardingSlackFlagReportEntry } from "@/lib/offboarding-review-slack-flag-report-types";
import type { OffboardingSlackFlagReport } from "@/lib/offboarding-review-slack-flag-report-types";
import {
  listOffboardingSlackFlagReportEntries,
  offboardingSlackThreadSnapshotFromFlagReportEntry,
  syncOffboardingDashboardSlackThreadsFromFlagReport,
} from "@/lib/offboarding-review-slack-flag-report-sync";

vi.mock("@/lib/offboarding-review-slack-lookup", () => ({
  lookupOffboardingSlackThreadForUser: vi.fn(),
}));

vi.mock("@/lib/offboarding-review", () => ({
  upsertOffboardingResultSnapshot: vi.fn(async (_input, updater) =>
    updater({
      authenticity: { status: "not_run" },
      extendedAuthenticity: { status: "not_run" },
      pangramWriterAuthenticity: { status: "not_run" },
      similarity: { status: "not_run" },
      templating: { status: "not_run" },
      slackThread: { status: "not_run" },
    } as never),
  ),
}));

vi.mock("@/lib/offboarding-review-user-statuses", () => ({
  promoteOffboardingStatusToThreadCreatedIfNeeded: vi.fn(async () => null),
}));

import { lookupOffboardingSlackThreadForUser } from "@/lib/offboarding-review-slack-lookup";
import { upsertOffboardingResultSnapshot } from "@/lib/offboarding-review";
import { promoteOffboardingStatusToThreadCreatedIfNeeded } from "@/lib/offboarding-review-user-statuses";

function entry(
  overrides: Partial<OffboardingSlackFlagReportEntry> = {},
): OffboardingSlackFlagReportEntry {
  return {
    threadTs: "100.0",
    userId: "fleet-1",
    dashboardRowId: "row-1",
    displayName: "Jane Doe",
    email: "jane@example.com",
    category: "warn_applied",
    thread: {
      threadTs: "100.0",
      threadRootTsSec: 100,
      threadUrl: "https://example.com/thread",
      previewText: "Jane Doe - jane@example.com",
      flags: {
        flags: [{ kind: "warn", label: "Warn", onThreadRoot: true }],
      },
      flagTimings: [],
    },
    threadCreatedAtIso: "2026-06-01T00:00:00.000Z",
    flagSummaryText: "🟡 Warn",
    notes: null,
    ...overrides,
  };
}

function reportWithEntries(
  entries: OffboardingSlackFlagReportEntry[],
): OffboardingSlackFlagReport {
  return {
    generatedAtIso: "2026-06-08T12:00:00.000Z",
    channelName: "offboarding-task-designers",
    sourceOfTruth: "slack",
    totalThreads: entries.length,
    excludedOrgDiscussionThreads: 0,
    linkedDashboardUsers: entries.filter((e) => e.dashboardRowId).length,
    archivePath: "/tmp/slackdump.sqlite",
    archiveUpdatedAtIso: null,
    refreshedArchive: false,
    recentWindowDays: 7,
    warnStaleDays: 14,
    windowStartIso: "2026-06-01T00:00:00.000Z",
    windowEndIso: "2026-06-08T12:00:00.000Z",
    categories: {
      offboard_action_completed: [],
      warn_stale_no_follow_up: [],
      warn_applied: entries,
      no_tags_after_7_days: [],
      remaining: [],
    },
  };
}

describe("offboarding-review-slack-flag-report-sync", () => {
  beforeEach(() => {
    vi.mocked(promoteOffboardingStatusToThreadCreatedIfNeeded).mockClear();
  });

  it("lists all report entries across categories", () => {
    const report = reportWithEntries([entry(), entry({ dashboardRowId: "row-2" })]);
    expect(listOffboardingSlackFlagReportEntries(report)).toHaveLength(2);
  });

  it("builds a found snapshot with reaction flags from a report entry", () => {
    const snapshot = offboardingSlackThreadSnapshotFromFlagReportEntry(
      entry(),
      "2026-06-08T12:00:00.000Z",
    );
    expect(snapshot.status).toBe("found");
    expect(snapshot.threadUrl).toContain("example.com/thread");
    expect(snapshot.reactionFlags.flags).toHaveLength(1);
  });

  it("syncs matched dashboard users and persists snapshots", async () => {
    vi.mocked(lookupOffboardingSlackThreadForUser).mockReset();
    vi.mocked(upsertOffboardingResultSnapshot).mockClear();

    const result = await syncOffboardingDashboardSlackThreadsFromFlagReport({
      report: reportWithEntries([entry()]),
      dashboardUsers: [
        {
          id: "row-1",
          userId: "fleet-1",
          matchedDisplayName: "Jane Doe",
          csvName: null,
          csvEmail: "jane@example.com",
          workflowStatus: "pending",
        },
      ],
    });

    expect(result.snapshotsByDashboardRowId["row-1"]?.status).toBe("found");
    expect(result.snapshotsByDashboardRowId["row-1"]?.reactionFlags.flags[0]?.kind).toBe(
      "warn",
    );
    expect(upsertOffboardingResultSnapshot).toHaveBeenCalledTimes(1);
    expect(promoteOffboardingStatusToThreadCreatedIfNeeded).toHaveBeenCalledTimes(1);
    expect(lookupOffboardingSlackThreadForUser).not.toHaveBeenCalled();
  });

  it("falls back to archive lookup when no report entry matches", async () => {
    vi.mocked(lookupOffboardingSlackThreadForUser).mockReset();
    vi.mocked(lookupOffboardingSlackThreadForUser).mockResolvedValue({
      status: "not_found",
      checkedAtIso: "2026-06-08T12:00:00.000Z",
      threadUrl: null,
      threadTs: null,
      threadCreatedAtIso: null,
      previewText: null,
      matchCount: 0,
      reactionFlags: { flags: [] },
      error: null,
    });

    const result = await syncOffboardingDashboardSlackThreadsFromFlagReport({
      report: reportWithEntries([]),
      dashboardUsers: [
        {
          id: "row-9",
          userId: "fleet-9",
          matchedDisplayName: "Nobody Here",
          csvName: null,
          csvEmail: "nobody@example.com",
          workflowStatus: "pending",
        },
      ],
    });

    expect(result.snapshotsByDashboardRowId["row-9"]?.status).toBe("not_found");
    expect(lookupOffboardingSlackThreadForUser).toHaveBeenCalledTimes(1);
    expect(promoteOffboardingStatusToThreadCreatedIfNeeded).toHaveBeenCalledTimes(1);
  });
});
