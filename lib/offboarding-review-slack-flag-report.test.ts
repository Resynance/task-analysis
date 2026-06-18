import { describe, expect, it } from "vitest";
import type { OffboardingSlackChannelMessage } from "@/lib/offboarding-review-slack-messages";
import {
  buildOffboardingSlackFlagReport,
  buildOffboardingSlackFlagReportThreads,
  qualifiesNoTagsAfter7Days,
  qualifiesOffboardActionCompleted,
  qualifiesWarnApplied,
  qualifiesWarnStaleNoFollowUp,
  type OffboardingSlackFlagReportUserInput,
} from "@/lib/offboarding-review-slack-flag-report";
import { buildOffboardingSlackFlagReportHtml } from "@/lib/offboarding-review-slack-flag-report-pdf";
import { analyzeOffboardingSlackThread } from "@/lib/offboarding-review-slack-thread-analysis";

const NOW = new Date("2026-06-08T12:00:00.000Z");
const NOW_MS = NOW.getTime();

function msg(
  tsRaw: string,
  text: string,
  reactions: OffboardingSlackChannelMessage["reactions"],
  threadTs: string | null = tsRaw,
): OffboardingSlackChannelMessage {
  return {
    id: Number.parseFloat(tsRaw),
    ts: Number.parseFloat(tsRaw),
    tsRaw,
    userId: "U1",
    text,
    threadTs,
    parentId: threadTs && threadTs !== tsRaw ? 1 : null,
    reactions,
  };
}

function user(id: string, name: string): OffboardingSlackFlagReportUserInput {
  return {
    id,
    userId: `fleet-${id}`,
    matchedDisplayName: name,
    csvName: name,
    csvEmail: `${id}@example.com`,
  };
}

describe("offboarding slack flag report", () => {
  it("classifies Slack threads into priority categories", () => {
    const recentOffboardTs = (NOW_MS / 1000 - 2 * 86_400).toFixed(6);
    const recentWarnTs = (NOW_MS / 1000 - 3 * 86_400).toFixed(6);
    const clearTs = (NOW_MS / 1000 - 4 * 86_400).toFixed(6);
    const staleWarnTs = (NOW_MS / 1000 - 20 * 86_400).toFixed(6);
    const staleUntaggedTs = (NOW_MS / 1000 - 10 * 86_400).toFixed(6);

    const messages: OffboardingSlackChannelMessage[] = [
      msg(
        recentOffboardTs,
        "Jane Offboard - jane@example.com",
        [
          { name: "red_circle", count: 1, users: ["U2"] },
          { name: "white_check_mark", count: 1, users: ["U3"] },
        ],
      ),
      msg(
        staleWarnTs,
        "Sam Stale - sam@example.com",
        [{ name: "large_yellow_circle", count: 1, users: ["U2"] }],
      ),
      msg(
        recentWarnTs,
        "Riley Recent - riley@example.com",
        [{ name: "large_yellow_circle", count: 1, users: ["U2"] }],
      ),
      msg(
        clearTs,
        "Casey Clear - casey@example.com",
        [{ name: "large_green_circle", count: 1, users: ["U2"] }],
      ),
      msg(staleUntaggedTs, "Pat Pending - pat@example.com", []),
    ];

    const built = buildOffboardingSlackFlagReportThreads({
      messages,
      channelId: "C0B6RPA9KL7",
      dashboardUsers: [
        user("jane", "Jane Offboard"),
        user("sam", "Sam Stale"),
        user("riley", "Riley Recent"),
        user("casey", "Casey Clear"),
        user("pat", "Pat Pending"),
      ],
    });

    const report = buildOffboardingSlackFlagReport({
      threads: built.threads,
      archivePath: "/tmp/slackdump.sqlite",
      archiveUpdatedAtIso: NOW.toISOString(),
      refreshedArchive: true,
      now: NOW,
    });

    expect(report.sourceOfTruth).toBe("slack");
    expect(report.totalThreads).toBe(5);
    expect(report.categories.offboard_action_completed.map((e) => e.displayName)).toEqual([
      "Jane Offboard",
    ]);
    expect(report.categories.warn_stale_no_follow_up.map((e) => e.displayName)).toEqual([
      "Sam Stale",
    ]);
    expect(report.categories.warn_applied.map((e) => e.displayName)).toEqual(["Riley Recent"]);
    expect(report.categories.no_tags_after_7_days.map((e) => e.displayName)).toEqual([
      "Pat Pending",
    ]);
    expect(report.categories.remaining.map((e) => e.displayName)).toEqual(["Casey Clear"]);
  });

  it("excludes org discussion threads from the report", () => {
    const recentTs = (NOW_MS / 1000 - 2 * 86_400).toFixed(6);
    const messages: OffboardingSlackChannelMessage[] = [
      msg(
        recentTs,
        "Jane Worker - jane@example.com",
        [{ name: "large_yellow_circle", count: 1, users: ["U2"] }],
      ),
      msg("99.0", "Reaction legend: • :red_circle: - Offboard", []),
      msg(
        "100.0",
        "<!channel> I wanted to propose making some changes to our flagging practice.",
        [],
      ),
    ];
    const built = buildOffboardingSlackFlagReportThreads({
      messages,
      channelId: "C0B6RPA9KL7",
      dashboardUsers: [],
    });
    expect(built.excludedOrgDiscussionThreads).toBe(2);
    expect(built.threads).toHaveLength(1);
    expect(built.threads[0]?.displayName).toBe("Jane Worker");
  });

  it("includes Slack threads even when they are not on the dashboard roster", () => {
    const recentTs = (NOW_MS / 1000 - 2 * 86_400).toFixed(6);
    const messages: OffboardingSlackChannelMessage[] = [
      msg(
        recentTs,
        "Unknown Person - unknown@example.com",
        [{ name: "large_yellow_circle", count: 1, users: ["U2"] }],
      ),
    ];
    const built = buildOffboardingSlackFlagReportThreads({
      messages,
      channelId: "C0B6RPA9KL7",
      dashboardUsers: [],
    });
    const report = buildOffboardingSlackFlagReport({
      threads: built.threads,
      archivePath: "/tmp/slackdump.sqlite",
      archiveUpdatedAtIso: null,
      refreshedArchive: false,
      now: NOW,
    });
    expect(report.totalThreads).toBe(1);
    expect(report.linkedDashboardUsers).toBe(0);
    expect(report.categories.warn_applied).toHaveLength(1);
    expect(report.categories.warn_applied[0]?.dashboardRowId).toBeNull();
  });

  it("sorts each category alphabetically by display name", () => {
    const recentTs = (NOW_MS / 1000 - 2 * 86_400).toFixed(6);
    const messages: OffboardingSlackChannelMessage[] = [
      msg(
        recentTs,
        "Zara Zulu - zara@example.com",
        [{ name: "large_yellow_circle", count: 1, users: ["U2"] }],
      ),
    ];
    const built = buildOffboardingSlackFlagReportThreads({
      messages,
      channelId: "C0B6RPA9KL7",
      dashboardUsers: [user("z", "Zara Zulu")],
    });
    const report = buildOffboardingSlackFlagReport({
      threads: built.threads,
      archivePath: "/tmp/slackdump.sqlite",
      archiveUpdatedAtIso: null,
      refreshedArchive: false,
      now: NOW,
    });
    expect(report.categories.warn_applied.map((e) => e.displayName)).toEqual([
      "Zara Zulu",
    ]);
  });

  it("evaluates qualification helpers", () => {
    const recentTs = String(NOW_MS / 1000 - 2 * 86_400);
    const staleTs = String(NOW_MS / 1000 - 20 * 86_400);
    const offboardDone = analyzeOffboardingSlackThread(
      [
        msg(recentTs, "User A", [
          { name: "red_circle", count: 1, users: ["U2"] },
          { name: "white_check_mark", count: 1, users: ["U3"] },
        ]),
      ],
      recentTs,
    );
    const staleWarn = analyzeOffboardingSlackThread(
      [
        msg(staleTs, "User B", [
          { name: "large_yellow_circle", count: 1, users: ["U2"] },
        ]),
      ],
      staleTs,
    );

    expect(qualifiesOffboardActionCompleted(offboardDone, NOW_MS)).toBe(true);
    expect(qualifiesWarnStaleNoFollowUp(staleWarn, NOW_MS)).toBe(true);
    expect(qualifiesWarnApplied(staleWarn, NOW_MS)).toBe(false);

    const staleUntaggedTs = String(NOW_MS / 1000 - 10 * 86_400);
    const untagged = analyzeOffboardingSlackThread(
      [msg(staleUntaggedTs, "User C", [])],
      staleUntaggedTs,
    );
    expect(qualifiesNoTagsAfter7Days(untagged, NOW_MS)).toBe(true);
    expect(qualifiesNoTagsAfter7Days(offboardDone, NOW_MS)).toBe(false);
  });

  it("renders printable HTML", () => {
    const threads = [
      {
        threadTs: "1.0",
        analysis: analyzeOffboardingSlackThread(
          [msg("1.0", "Jane Offboard", [])],
          "1.0",
        ),
        displayName: "Jane Offboard",
        email: "jane@example.com",
        userId: "fleet-jane",
        dashboardRowId: "jane",
      },
    ];
    const report = buildOffboardingSlackFlagReport({
      threads,
      archivePath: "/tmp/slackdump.sqlite",
      archiveUpdatedAtIso: null,
      refreshedArchive: false,
      now: NOW,
    });
    const html = buildOffboardingSlackFlagReportHtml(report);
    expect(html).toContain("Offboarding Slack flag report");
    expect(html).toContain("Source: Slack worker-review threads");
    expect(html).toContain("No reaction tags after 7 days");
    expect(html).toContain("Remaining threads");
    expect(html).toContain("Jane Offboard");
    expect(html).toContain("Save as PDF");
  });
});
