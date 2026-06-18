import { describe, expect, it } from "vitest";
import {
  actionReadyAtFromThreadCreated,
  isOffboardingActionReady24h,
  shouldPromoteOffboardingStatusToThreadCreated,
  slackThreadTsToIso,
  threadCreatedAtFromSlackSnapshot,
} from "@/lib/offboarding-review-thread-action";
import type { OffboardingReviewSlackThreadSnapshot } from "@/lib/offboarding-review-shared";
import { emptyOffboardingSlackReactionFlagSummary } from "@/lib/offboarding-review-slack-reaction-flags";

function slackFound(
  overrides: Partial<OffboardingReviewSlackThreadSnapshot> = {},
): OffboardingReviewSlackThreadSnapshot {
  return {
    status: "found",
    threadTs: "1717200000.000100",
    threadCreatedAtIso: null,
    threadUrl: "https://example.com",
    previewText: "Offboarding thread",
    matchCount: 1,
    checkedAtIso: "2026-05-01T12:00:00.000Z",
    reactionFlags: emptyOffboardingSlackReactionFlagSummary(),
    error: null,
    ...overrides,
  };
}

describe("offboarding thread action readiness", () => {
  it("converts Slack thread_ts to ISO", () => {
    expect(slackThreadTsToIso("1717200000")).toBe("2024-06-01T00:00:00.000Z");
    expect(slackThreadTsToIso("")).toBeNull();
  });

  it("prefers threadCreatedAtIso over threadTs", () => {
    const iso = "2026-05-01T10:00:00.000Z";
    expect(
      threadCreatedAtFromSlackSnapshot(
        slackFound({ threadCreatedAtIso: iso, threadTs: "1717200000.000100" }),
      ),
    ).toBe(iso);
  });

  it("computes action-ready time 24h after thread creation", () => {
    expect(actionReadyAtFromThreadCreated("2026-05-01T10:00:00.000Z")).toBe(
      "2026-05-02T10:00:00.000Z",
    );
  });

  it("is ready when 24h elapsed for pending/thread_created with found thread", () => {
    const threadCreatedAtIso = "2026-05-01T10:00:00.000Z";
    const nowMs = Date.parse("2026-05-02T11:00:00.000Z");
    expect(
      isOffboardingActionReady24h({
        slackThread: slackFound({ threadCreatedAtIso }),
        workflowStatus: "thread_created",
        nowMs,
      }),
    ).toBe(true);
    expect(
      isOffboardingActionReady24h({
        slackThread: slackFound({ threadCreatedAtIso }),
        workflowStatus: "pending",
        nowMs,
      }),
    ).toBe(true);
  });

  it("is not ready before 24h or without a found thread", () => {
    const threadCreatedAtIso = "2026-05-01T10:00:00.000Z";
    const beforeReady = Date.parse("2026-05-02T09:00:00.000Z");
    expect(
      isOffboardingActionReady24h({
        slackThread: slackFound({ threadCreatedAtIso }),
        workflowStatus: "thread_created",
        nowMs: beforeReady,
      }),
    ).toBe(false);
    expect(
      isOffboardingActionReady24h({
        slackThread: { ...slackFound(), status: "not_found" },
        workflowStatus: "thread_created",
        nowMs: Date.parse("2026-05-03T00:00:00.000Z"),
      }),
    ).toBe(false);
  });

  it("excludes monitoring, boot, and cleared statuses", () => {
    const threadCreatedAtIso = "2020-01-01T00:00:00.000Z";
    const nowMs = Date.parse("2026-06-01T00:00:00.000Z");
    for (const workflowStatus of ["monitoring", "boot", "cleared"] as const) {
      expect(
        isOffboardingActionReady24h({
          slackThread: slackFound({ threadCreatedAtIso }),
          workflowStatus,
          nowMs,
        }),
      ).toBe(false);
    }
  });

  it("promotes only pending users with a found Slack thread", () => {
    expect(
      shouldPromoteOffboardingStatusToThreadCreated("pending", slackFound()),
    ).toBe(true);
    expect(
      shouldPromoteOffboardingStatusToThreadCreated(
        "pending",
        slackFound({ status: "not_found" }),
      ),
    ).toBe(false);
    expect(
      shouldPromoteOffboardingStatusToThreadCreated("thread_created", slackFound()),
    ).toBe(false);
    expect(
      shouldPromoteOffboardingStatusToThreadCreated("monitoring", slackFound()),
    ).toBe(false);
  });
});
