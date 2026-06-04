import { describe, expect, it } from "vitest";
import {
  countOffboardingReviewUsersByDashboardStatus,
  countOffboardingReviewUsersByWorkflowStatus,
  filterOffboardingReviewUsersByDashboardStatus,
  filterOffboardingReviewUsersByWorkflowStatus,
  nextOffboardingUserStatusRecord,
  offboardingReviewDashboardHasStatusFilter,
  offboardingReviewStatusesForDashboardMode,
  partitionOffboardingReviewUsers,
  recheckAtFromMonitoringStart,
  resolveOffboardingReviewWorkflowStatus,
  sortOffboardingReviewUsersByRecheckPriority,
  sortOffboardingReviewUsersForDashboard,
  sourceNotesIndicateBoot,
} from "@/lib/offboarding-review-workflow-status";

describe("offboarding review workflow status", () => {
  it("detects boot in source notes fields", () => {
    expect(
      sourceNotesIndicateBoot({
        conclusion: null,
        source: "Boot",
        notes: null,
      }),
    ).toBe(true);
    expect(
      sourceNotesIndicateBoot({
        conclusion: "Review",
        source: "slack",
        notes: "waiting on boot sequence",
      }),
    ).toBe(true);
    expect(
      sourceNotesIndicateBoot({
        conclusion: "Review",
        source: "slack",
        notes: null,
      }),
    ).toBe(false);
  });

  it("prefers saved status over inference", () => {
    expect(
      resolveOffboardingReviewWorkflowStatus({
        savedStatus: "monitoring",
        conclusion: null,
        source: "Boot",
        notes: null,
      }),
    ).toBe("monitoring");
  });

  it("defaults to boot or pending", () => {
    expect(
      resolveOffboardingReviewWorkflowStatus({
        savedStatus: null,
        conclusion: null,
        source: "boot",
        notes: null,
      }),
    ).toBe("boot");
    expect(
      resolveOffboardingReviewWorkflowStatus({
        savedStatus: null,
        conclusion: null,
        source: null,
        notes: null,
      }),
    ).toBe("pending");
  });

  it("sets recheck two weeks after monitoring start", () => {
    const started = "2026-01-01T12:00:00.000Z";
    expect(recheckAtFromMonitoringStart(started)).toBe("2026-01-15T12:00:00.000Z");
  });

  it("records monitoring timestamps on transition to monitoring", () => {
    const now = "2026-06-01T12:00:00.000Z";
    const record = nextOffboardingUserStatusRecord(null, "monitoring", now);
    expect(record).toEqual({
      status: "monitoring",
      monitoringStartedAtIso: now,
      recheckAtIso: "2026-06-15T12:00:00.000Z",
    });
  });

  it("preserves monitoring timestamps when already monitoring", () => {
    const previous = {
      status: "monitoring" as const,
      monitoringStartedAtIso: "2026-01-01T12:00:00.000Z",
      recheckAtIso: "2026-01-15T12:00:00.000Z",
    };
    const record = nextOffboardingUserStatusRecord(previous, "monitoring");
    expect(record.monitoringStartedAtIso).toBe(previous.monitoringStartedAtIso);
    expect(record.recheckAtIso).toBe(previous.recheckAtIso);
  });

  it("clears monitoring timestamps when leaving monitoring", () => {
    const record = nextOffboardingUserStatusRecord(
      {
        status: "monitoring",
        monitoringStartedAtIso: "2026-01-01T12:00:00.000Z",
        recheckAtIso: "2026-01-15T12:00:00.000Z",
      },
      "pending",
    );
    expect(record.monitoringStartedAtIso).toBeNull();
    expect(record.recheckAtIso).toBeNull();
  });

  it("partitions users into active, boot, and cleared dashboards", () => {
    const { active, boot, cleared } = partitionOffboardingReviewUsers([
      { workflowStatus: "pending", id: "active" },
      { workflowStatus: "boot", id: "boot" },
      { workflowStatus: "cleared", id: "cleared" },
      { workflowStatus: "monitoring", id: "monitoring" },
    ]);
    expect(active.map((u) => u.id)).toEqual(["active", "monitoring"]);
    expect(boot.map((u) => u.id)).toEqual(["boot"]);
    expect(cleared.map((u) => u.id)).toEqual(["cleared"]);
  });

  it("sorts past-due rechecks to the top and boot-status users to the bottom", () => {
    const sorted = sortOffboardingReviewUsersForDashboard([
      {
        recheckAtIso: null,
        workflowStatus: "boot",
        latestPromptCreatedAtIso: "2026-03-01T00:00:00.000Z",
        actionReady24h: false,
        id: "boot-a",
      },
      {
        recheckAtIso: "2099-01-01T00:00:00.000Z",
        workflowStatus: "monitoring",
        latestPromptCreatedAtIso: "2026-02-01T00:00:00.000Z",
        actionReady24h: false,
        id: "upcoming-recheck",
      },
      {
        recheckAtIso: "2020-01-01T00:00:00.000Z",
        workflowStatus: "monitoring",
        latestPromptCreatedAtIso: "2026-01-01T00:00:00.000Z",
        actionReady24h: false,
        id: "due-recheck-old",
      },
      {
        recheckAtIso: "2024-06-01T00:00:00.000Z",
        workflowStatus: "monitoring",
        latestPromptCreatedAtIso: "2026-01-15T00:00:00.000Z",
        actionReady24h: false,
        id: "due-recheck-newer",
      },
      {
        recheckAtIso: null,
        workflowStatus: "pending",
        latestPromptCreatedAtIso: "2026-01-01T00:00:00.000Z",
        actionReady24h: false,
        id: "pending",
      },
      {
        recheckAtIso: null,
        workflowStatus: "boot",
        latestPromptCreatedAtIso: "2026-04-01T00:00:00.000Z",
        actionReady24h: false,
        id: "boot-b",
      },
    ]);
    expect(sorted.map((u) => u.id)).toEqual([
      "due-recheck-old",
      "due-recheck-newer",
      "upcoming-recheck",
      "pending",
      "boot-a",
      "boot-b",
    ]);
  });

  it("lists filterable statuses per dashboard mode", () => {
    expect(offboardingReviewStatusesForDashboardMode("active")).toEqual([
      "pending",
      "thread_created",
      "monitoring",
    ]);
    expect(offboardingReviewStatusesForDashboardMode("boot")).toEqual(["boot"]);
    expect(offboardingReviewDashboardHasStatusFilter("active")).toBe(true);
    expect(offboardingReviewDashboardHasStatusFilter("boot")).toBe(false);
  });

  it("filters users by workflow status", () => {
    const users = [
      { workflowStatus: "pending" as const, id: "a" },
      { workflowStatus: "monitoring" as const, id: "b" },
      { workflowStatus: "pending" as const, id: "c" },
    ];
    expect(filterOffboardingReviewUsersByWorkflowStatus(users, null)).toHaveLength(3);
    expect(
      filterOffboardingReviewUsersByWorkflowStatus(users, "monitoring").map((u) => u.id),
    ).toEqual(["b"]);
    expect(countOffboardingReviewUsersByWorkflowStatus(users, ["pending", "monitoring"])).toEqual(
      expect.objectContaining({ pending: 2, monitoring: 1, thread_created: 0 }),
    );
  });

  it("sorts by last task created while keeping boot users at the bottom", () => {
    const sorted = sortOffboardingReviewUsersForDashboard(
      [
        {
          recheckAtIso: null,
          workflowStatus: "pending",
          latestPromptCreatedAtIso: "2026-01-01T00:00:00.000Z",
          actionReady24h: false,
          id: "older",
        },
        {
          recheckAtIso: "2099-01-01T00:00:00.000Z",
          workflowStatus: "monitoring",
          latestPromptCreatedAtIso: "2026-03-01T00:00:00.000Z",
          actionReady24h: false,
          id: "newer-recheck",
        },
        {
          recheckAtIso: null,
          workflowStatus: "boot",
          latestPromptCreatedAtIso: "2026-06-01T00:00:00.000Z",
          actionReady24h: false,
          id: "boot-newest",
        },
        {
          recheckAtIso: null,
          workflowStatus: "pending",
          latestPromptCreatedAtIso: "2026-05-01T00:00:00.000Z",
          actionReady24h: false,
          id: "newest",
        },
      ],
      "last_task_created_desc",
    );
    expect(sorted.map((u) => u.id)).toEqual([
      "newest",
      "newer-recheck",
      "older",
      "boot-newest",
    ]);
  });

  it("prioritizes action-ready users after past-due rechecks", () => {
    const sorted = sortOffboardingReviewUsersForDashboard([
      {
        recheckAtIso: null,
        workflowStatus: "pending",
        latestPromptCreatedAtIso: null,
        actionReady24h: false,
        id: "plain-pending",
      },
      {
        recheckAtIso: null,
        workflowStatus: "thread_created",
        latestPromptCreatedAtIso: null,
        actionReady24h: true,
        id: "action-ready",
      },
      {
        recheckAtIso: "2020-01-01T00:00:00.000Z",
        workflowStatus: "monitoring",
        latestPromptCreatedAtIso: null,
        actionReady24h: false,
        id: "due-recheck",
      },
    ]);
    expect(sorted.map((u) => u.id)).toEqual([
      "due-recheck",
      "action-ready",
      "plain-pending",
    ]);
  });

  it("filters and counts action-ready users", () => {
    const users = [
      { workflowStatus: "pending" as const, actionReady24h: true, id: "ready" },
      { workflowStatus: "thread_created" as const, actionReady24h: false, id: "waiting" },
      { workflowStatus: "monitoring" as const, actionReady24h: false, id: "monitoring" },
    ];
    expect(
      filterOffboardingReviewUsersByDashboardStatus(users, "action_ready").map((u) => u.id),
    ).toEqual(["ready"]);
    expect(
      countOffboardingReviewUsersByDashboardStatus(users, [
        "pending",
        "thread_created",
        "monitoring",
      ]),
    ).toEqual(
      expect.objectContaining({ all: 3, action_ready: 1, pending: 1, thread_created: 1 }),
    );
  });
});
