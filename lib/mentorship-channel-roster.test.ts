import { describe, expect, it } from "vitest";
import {
  buildSlackEmailLookup,
  buildUserKeyToSlackIdMapFromChannel,
  collectEmailsForPodMemberKeys,
  resolveMentorSlackUserIdsForChannel,
  resolveSlackIdsForPodUserKeys,
  resolveSlackUserIdsForPodMemberEmails,
} from "@/lib/mentorship-channel-roster";

describe("mentorship-channel-roster", () => {
  it("merges CSV emails into slack lookup", () => {
    const lookup = buildSlackEmailLookup(
      ["U_A", "U_B"],
      new Map([["U_A", "from-sqlite@example.com"]]),
      [
        {
          channelId: "C1",
          channelName: "ch",
          userId: "U_B",
          slackUsername: "b",
          realName: null,
          email: "from-csv@example.com",
        },
      ],
    );
    expect(lookup.get("U_A")).toBe("from-sqlite@example.com");
    expect(lookup.get("U_B")).toBe("from-csv@example.com");
  });

  it("resolves pod member emails to slack ids", () => {
    const lookup = new Map([
      ["U_A", "alice@example.com"],
      ["U_B", "bob@example.com"],
    ]);
    expect(
      resolveSlackUserIdsForPodMemberEmails(
        ["U_A", "U_B", "U_C"],
        lookup,
        new Set(["alice@example.com"]),
      ),
    ).toEqual(["U_A"]);
  });

  it("collects emails from id keys via profiles", () => {
    const emails = collectEmailsForPodMemberKeys(
      ["id:abc"],
      [{ id: "abc", email: "mentor@example.com", name: "M" }],
    );
    expect(emails.has("mentor@example.com")).toBe(true);
  });

  it("maps pod user keys to slack ids via channel csv", () => {
    const rows = [
      {
        channelId: "C1",
        channelName: "ch",
        userId: "U_MENTOR",
        slackUsername: "mentor1",
        realName: "Mentor One",
        email: "mentor@example.com",
      },
    ];
    const map = buildUserKeyToSlackIdMapFromChannel(rows);
    expect(
      resolveSlackIdsForPodUserKeys(["email:mentor@example.com"], map, []),
    ).toEqual(new Set(["U_MENTOR"]));
  });

  it("includes db mentor keys and extra slack ids; filters message mentors by name", () => {
    const rows = [
      {
        channelId: "C1",
        channelName: "ch",
        userId: "U_DB",
        slackUsername: "dbmentor",
        realName: "DB Mentor",
        email: "db@example.com",
      },
      {
        channelId: "C1",
        channelName: "ch",
        userId: "U_MSG",
        slackUsername: "stranger",
        realName: "Wrong Person",
        email: null,
      },
      {
        channelId: "C1",
        channelName: "ch",
        userId: "U_INTRO",
        slackUsername: "intro",
        realName: "DB Mentor",
        email: null,
      },
    ];
    const userKeyToSlackId = buildUserKeyToSlackIdMapFromChannel(rows);
    const mentors = resolveMentorSlackUserIdsForChannel({
      channelId: "C1",
      mentorUserKeys: ["email:db@example.com"],
      emailsBySlackId: new Map([["U_DB", "db@example.com"]]),
      messageMentorIds: ["U_MSG", "U_INTRO"],
      profiles: [],
      channelRows: rows,
      userKeyToSlackId,
      extraMentorSlackUserIds: ["U_EXTRA"],
      channelRosterUserIds: ["U_DB", "U_MSG", "U_INTRO"],
      mentorDisplayNames: ["DB Mentor"],
    });
    expect(mentors.has("U_MSG")).toBe(false);
    expect(mentors.has("U_INTRO")).toBe(true);
    expect(mentors.has("U_DB")).toBe(true);
    expect(mentors.has("U_EXTRA")).toBe(true);
  });

  it("matches mentors by slack username when channel csv has no email", () => {
    const rows = [
      {
        channelId: "C1",
        channelName: "ch",
        userId: "U_ALLY",
        slackUsername: "alexisjaquay",
        realName: "Alexis JaQuay",
        email: null,
      },
    ];
    const mentors = resolveMentorSlackUserIdsForChannel({
      channelId: "C1",
      mentorUserKeys: ["id:8d21e87d-2fa4-4b30-899e-06185cd802c9"],
      emailsBySlackId: new Map(),
      messageMentorIds: [],
      profiles: [
        {
          id: "8d21e87d-2fa4-4b30-899e-06185cd802c9",
          fullName: "Alexis JaQuay",
          email: "alexisjaquay@gmail.com",
        },
      ],
      channelRows: rows,
      channelRosterUserIds: ["U_ALLY"],
    });
    expect(mentors.has("U_ALLY")).toBe(true);
  });
});
