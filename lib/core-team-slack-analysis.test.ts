import { describe, expect, it } from "vitest";
import {
  aggregateSlackUserActivity,
  filterSlackUserActivityExcludingIds,
} from "@/lib/core-team-slack-analysis";
import {
  CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS,
  coreTeamSlackAnalysisActivityWindow,
  coreTeamSlackArchiveTimeWindow,
  filterSlackHumanMessagesInWindow,
  slackdumpTimeWindowArgs,
  slackdumpResumeArgs,
} from "@/lib/core-team-slack-analysis-shared";
import type { SlackHumanMessage } from "@/lib/mentorship-slack-engagement";

describe("core-team-slack-analysis", () => {
  it("aggregates message and response counts per user across channels", () => {
    const messagesA: SlackHumanMessage[] = [
      { id: 1, ts: 1, userId: "U_A", threadTs: "1", parentId: null },
      { id: 2, ts: 2, userId: "U_A", threadTs: "1", parentId: 1 },
      { id: 3, ts: 3, userId: "U_B", threadTs: "3", parentId: null },
    ];
    const messagesB: SlackHumanMessage[] = [
      { id: 4, ts: 4, userId: "U_A", threadTs: "4", parentId: null },
    ];

    const byUser = aggregateSlackUserActivity({
      channels: [
        {
          channelName: "ext-fleet-task-designers",
          channelId: "C1",
          messages: messagesA,
        },
        {
          channelName: "ext-fleet-task-designers-qa",
          channelId: "C2",
          messages: messagesB,
        },
      ],
    });

    expect(byUser.get("U_A")).toMatchObject({
      messageCount: 2,
      responseCount: 1,
    });
    expect(byUser.get("U_B")).toMatchObject({
      messageCount: 1,
      responseCount: 0,
    });
  });

  it("skips bot users", () => {
    const byUser = aggregateSlackUserActivity({
      channels: [
        {
          channelName: "ext-fleet-task-designers",
          channelId: "C1",
          messages: [
            { id: 1, ts: 1, userId: "B_BOT", threadTs: "1", parentId: null },
            { id: 2, ts: 2, userId: "U_HUMAN", threadTs: "2", parentId: null },
          ],
        },
      ],
    });

    expect(byUser.has("B_BOT")).toBe(false);
    expect(byUser.get("U_HUMAN")?.messageCount).toBe(1);
  });

  it("excludes users who are members of the core team channel", () => {
    const byUser = aggregateSlackUserActivity({
      channels: [
        {
          channelName: "ext-fleet-task-designers",
          channelId: "C1",
          messages: [
            { id: 1, ts: 1, userId: "U_CORE", threadTs: "1", parentId: null },
            { id: 2, ts: 2, userId: "U_CANDIDATE", threadTs: "2", parentId: null },
          ],
        },
      ],
    });

    const { filtered, excludedCount } = filterSlackUserActivityExcludingIds(byUser, [
      "U_CORE",
    ]);

    expect(excludedCount).toBe(1);
    expect(filtered.has("U_CORE")).toBe(false);
    expect(filtered.get("U_CANDIDATE")?.messageCount).toBe(1);
  });

  it("filters messages to a rolling activity window", () => {
    const now = new Date("2026-06-10T12:00:00.000Z");
    const window = coreTeamSlackAnalysisActivityWindow(now);
    expect(window.windowDays).toBe(CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS);

    const messages: SlackHumanMessage[] = [
      { id: 1, ts: window.sinceSec - 1, userId: "U_OLD", threadTs: "1", parentId: null },
      { id: 2, ts: window.sinceSec, userId: "U_NEW", threadTs: "2", parentId: null },
      { id: 3, ts: window.untilSec + 1, userId: "U_FUTURE", threadTs: "3", parentId: null },
    ];

    const filtered = filterSlackHumanMessagesInWindow(
      messages,
      window.sinceSec,
      window.untilSec,
    );
    expect(filtered.map((message) => message.userId)).toEqual(["U_NEW"]);
  });

  it("formats slackdump archive time window for rolling refreshes", () => {
    const now = new Date("2026-06-10T12:00:00.000Z");
    const window = coreTeamSlackArchiveTimeWindow(now);
    expect(window.windowDays).toBe(CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS);
    expect(window.timeFrom).toBe("2026-05-11T12:00:00");
    expect(window.timeTo).toBe("2026-06-10T12:00:00");
    expect(slackdumpTimeWindowArgs(window)).toEqual([
      "-time-from",
      "2026-05-11T12:00:00",
      "-time-to",
      "2026-06-10T12:00:00",
    ]);
  });

  it("builds resume args without time window flags", () => {
    expect(slackdumpResumeArgs("/tmp/archive", "C123")).toEqual([
      "resume",
      "/tmp/archive",
      "C123",
    ]);
  });
});
