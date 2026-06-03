import { describe, expect, it } from "vitest";
import {
  buildWeeklyMessageSeries,
  computeActiveMemberWindows,
  computeChannelMemberMessageStats,
  computeMentorReplyRate,
  formatIsoWeekKeyAsChartLabel,
  isoWeekStartUtc,
  resolveSlackUserIdsForPodMembers,
  slackArchiveLooksStale,
  type SlackHumanMessage,
} from "@/lib/mentorship-slack-engagement";
describe("mentorship-slack-engagement", () => {
  const mentors = new Set(["U_MENTOR"]);
  const now = new Date("2026-05-18T12:00:00.000Z");
  const nowSec = now.getTime() / 1000;

  it("computes active member percent for roster", () => {
    const messages: SlackHumanMessage[] = [
      {
        id: 1,
        ts: nowSec - 2 * 86400,
        userId: "U_A",
        threadTs: null,
        parentId: null,
      },
      {
        id: 2,
        ts: nowSec - 20 * 86400,
        userId: "U_B",
        threadTs: null,
        parentId: null,
      },
    ];
    const windows = computeActiveMemberWindows(messages, ["U_A", "U_B", "U_C"], now);
    const w7 = windows.find((w) => w.windowDays === 7);
    expect(w7?.activeCount).toBe(1);
    expect(w7?.rosterCount).toBe(3);
    expect(w7?.activePercent).toBeCloseTo(33.3, 1);
    expect(w7?.rosterScope).toBe("channel");
  });

  it("resolves pod member emails to slack roster ids", () => {
    const emails = new Map([
      ["U_A", "alice@example.com"],
      ["U_B", "bob@example.com"],
    ]);
    expect(
      resolveSlackUserIdsForPodMembers(
        ["U_A", "U_B", "U_C"],
        emails,
        ["email:alice@example.com", "email:bob@example.com"],
      ),
    ).toEqual(["U_A", "U_B"]);
  });

  it("computes mentor reply rate for mentee-started threads", () => {
    const messages: SlackHumanMessage[] = [
      {
        id: 1,
        ts: nowSec - 100,
        userId: "U_MENTEE",
        threadTs: "100.0",
        parentId: null,
      },
      {
        id: 2,
        ts: nowSec - 50,
        userId: "U_MENTOR",
        threadTs: "100.0",
        parentId: 1,
      },
      {
        id: 3,
        ts: nowSec - 80,
        userId: "U_MENTEE",
        threadTs: "80.0",
        parentId: null,
      },
    ];
    const r = computeMentorReplyRate(messages, mentors, {
      sinceSec: nowSec - 7 * 86400,
    });
    expect(r.menteeStartedThreads).toBe(1);
    expect(r.mentorRepliedThreads).toBe(1);
    expect(r.replyRatePercent).toBe(100);
  });

  it("can include single-message threads when opted out", () => {
    const messages: SlackHumanMessage[] = [
      {
        id: 1,
        ts: nowSec - 100,
        userId: "U_MENTEE",
        threadTs: "100.0",
        parentId: null,
      },
      {
        id: 3,
        ts: nowSec - 80,
        userId: "U_MENTEE",
        threadTs: "80.0",
        parentId: null,
      },
    ];
    const r = computeMentorReplyRate(messages, mentors, {
      sinceSec: nowSec - 7 * 86400,
      excludeSingleMessageThreads: false,
    });
    expect(r.menteeStartedThreads).toBe(2);
    expect(r.mentorRepliedThreads).toBe(0);
  });

  it("uses the real thread starter and full thread history for mentor reply rate", () => {
    const threadRootTs = nowSec - 40 * 86400;
    const messages: SlackHumanMessage[] = [
      {
        id: 1,
        ts: threadRootTs,
        userId: "U_MENTEE",
        threadTs: `${threadRootTs}`,
        parentId: null,
      },
      {
        id: 2,
        ts: threadRootTs + 5,
        userId: "U_MENTOR",
        threadTs: `${threadRootTs}`,
        parentId: 1,
      },
      {
        id: 3,
        ts: nowSec - 2 * 86400,
        userId: "U_MENTEE",
        threadTs: `${threadRootTs}`,
        parentId: 1,
      },
    ];
    const r = computeMentorReplyRate(messages, mentors, {
      sinceSec: nowSec - 7 * 86400,
    });
    expect(r.menteeStartedThreads).toBe(0);
    expect(r.mentorRepliedThreads).toBe(0);
    expect(r.replyRatePercent).toBeNull();
  });

  it("counts mentor replies on threads started in the window", () => {
    const threadRootTs = nowSec - 3 * 86400;
    const messages: SlackHumanMessage[] = [
      {
        id: 1,
        ts: threadRootTs,
        userId: "U_MENTEE",
        threadTs: `${threadRootTs}`,
        parentId: null,
      },
      {
        id: 2,
        ts: threadRootTs + 60,
        userId: "U_MENTOR",
        threadTs: `${threadRootTs}`,
        parentId: 1,
      },
    ];
    const r = computeMentorReplyRate(messages, mentors, {
      sinceSec: nowSec - 7 * 86400,
    });
    expect(r.menteeStartedThreads).toBe(1);
    expect(r.mentorRepliedThreads).toBe(1);
    expect(r.replyRatePercent).toBe(100);
  });

  it("flags stale archives when latest message is old", () => {
    const now = new Date("2026-05-19T12:00:00.000Z");
    expect(
      slackArchiveLooksStale("2026-05-18T19:00:00.000Z", now),
    ).toBe(false);
    expect(
      slackArchiveLooksStale("2026-04-26T15:00:00.000Z", now),
    ).toBe(true);
  });

  it("builds weekly message buckets", () => {
    const messages: SlackHumanMessage[] = [
      {
        id: 1,
        ts: nowSec,
        userId: "U_A",
        threadTs: null,
        parentId: null,
      },
    ];
    const series = buildWeeklyMessageSeries(messages, { weekCount: 4, until: now });
    expect(series.length).toBeGreaterThan(0);
    expect(series.some((p) => p.messageCount > 0)).toBe(true);
    for (const point of series) {
      expect(point.label).not.toMatch(/^W\d+$/);
      expect(point.label).toMatch(/^[A-Z][a-z]{2} \d{1,2}$/);
    }
  });

  it("formats ISO week keys as week-start dates", () => {
    expect(formatIsoWeekKeyAsChartLabel("2026-W20")).toBe("May 11");
    const start = isoWeekStartUtc("2026-W20");
    expect(start?.toISOString().slice(0, 10)).toBe("2026-05-11");
  });

  it("ranks channel members by 30d message volume", () => {
    const messages: SlackHumanMessage[] = [
      {
        id: 1,
        ts: nowSec - 2 * 86400,
        userId: "U_MENTOR",
        threadTs: null,
        parentId: null,
      },
      {
        id: 2,
        ts: nowSec - 3 * 86400,
        userId: "U_MENTOR",
        threadTs: null,
        parentId: null,
      },
      {
        id: 3,
        ts: nowSec - 4 * 86400,
        userId: "U_QUIET",
        threadTs: null,
        parentId: null,
      },
    ];
    const emails = new Map([["U_MENTOR", "mentor@example.com"]]);
    const displayNames = new Map([["U_MENTOR", "Mentor One (@mentor1)"]]);
    const stats = computeChannelMemberMessageStats(
      messages,
      ["U_MENTOR", "U_QUIET"],
      mentors,
      emails,
      now,
      displayNames,
    );
    expect(stats[0]?.slackUserId).toBe("U_MENTOR");
    expect(stats[0]?.messageCount30d).toBe(2);
    expect(stats[0]?.isMentor).toBe(true);
  });
});
