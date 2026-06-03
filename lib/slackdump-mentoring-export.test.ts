import { describe, expect, it } from "vitest";

import {
  channelMembershipLooksStale,
  channelNameMatchesPattern,
  escapeCsvField,
  filterChannelsByNamePattern,
  mentoringMembersToCsv,
  sqliteLikePattern,
  type ChannelMemberCountRow,
} from "@/lib/slackdump-mentoring-export";

describe("slackdump-mentoring-export", () => {
  it("matches channel names case-insensitively", () => {
    expect(
      channelNameMatchesPattern("ext-fleet-mentoring-1-promptonauts", "mentoring"),
    ).toBe(true);
    expect(channelNameMatchesPattern("general", "mentoring")).toBe(false);
  });

  it("builds sqlite LIKE pattern", () => {
    expect(sqliteLikePattern("mentoring")).toBe("%mentoring%");
  });

  it("filters channel list", () => {
    const channels = [
      { id: "C1", name: "ext-fleet-mentoring-1" },
      { id: "C2", name: "random" },
    ];
    expect(filterChannelsByNamePattern(channels, "mentoring")).toEqual([
      { id: "C1", name: "ext-fleet-mentoring-1" },
    ]);
  });

  it("escapes CSV fields", () => {
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
  });

  it("detects stale channel membership", () => {
    const stale: ChannelMemberCountRow = {
      channelId: "C1",
      channelName: "ext-fleet-mentoring-3-timelords",
      slackNumMembers: 44,
      archivedMemberCount: 14,
    };
    expect(channelMembershipLooksStale(stale)).toBe(true);
    expect(
      channelMembershipLooksStale({ ...stale, archivedMemberCount: 44 }),
    ).toBe(false);
  });

  it("renders CSV rows", () => {
    const csv = mentoringMembersToCsv([
      {
        channelId: "C1",
        channelName: "ext-fleet-mentoring-1",
        userId: "U1",
        slackUsername: "alice",
        realName: "Alice",
        email: "a@example.com",
      },
    ]);
    expect(csv).toContain("channel_id,channel_name");
    expect(csv).toContain("C1,ext-fleet-mentoring-1,U1,alice,Alice,a@example.com");
  });
});
