import { describe, expect, it } from "vitest";
import {
  countUserSlackActivityInChannel,
  isSlackThreadReply,
  resolveApplicantSlackUserIds,
} from "@/lib/core-team-applications-slack-stats";
import type { SlackHumanMessage } from "@/lib/mentorship-slack-engagement";

describe("core-team-applications-slack-stats", () => {
  it("treats parentId as a thread reply", () => {
    const message: SlackHumanMessage = {
      id: 2,
      ts: 100.1,
      userId: "U_A",
      threadTs: "100.0",
      parentId: 1,
    };
    expect(isSlackThreadReply(message)).toBe(true);
  });

  it("treats threadTs differing from ts as a thread reply", () => {
    const message: SlackHumanMessage = {
      id: 2,
      ts: 100.1,
      userId: "U_A",
      threadTs: "100.0",
      parentId: null,
    };
    expect(isSlackThreadReply(message)).toBe(true);
  });

  it("treats top-level posts as messages", () => {
    const message: SlackHumanMessage = {
      id: 1,
      ts: 100.0,
      userId: "U_A",
      threadTs: "100.0",
      parentId: null,
    };
    expect(isSlackThreadReply(message)).toBe(false);
  });

  it("counts messages and responses separately for matched users", () => {
    const messages: SlackHumanMessage[] = [
      {
        id: 1,
        ts: 100.0,
        userId: "U_A",
        threadTs: "100.0",
        parentId: null,
      },
      {
        id: 2,
        ts: 100.1,
        userId: "U_A",
        threadTs: "100.0",
        parentId: 1,
      },
      {
        id: 3,
        ts: 101.0,
        userId: "U_B",
        threadTs: "101.0",
        parentId: null,
      },
      {
        id: 4,
        ts: 102.0,
        userId: "U_A",
        threadTs: "102.0",
        parentId: null,
      },
    ];

    expect(
      countUserSlackActivityInChannel(messages, new Set(["U_A"])),
    ).toEqual({ messageCount: 2, responseCount: 1 });
  });

  it("matches applicants by Fleet id email and Slack archive username", () => {
    const db = {
      prepare(sql: string) {
        if (sql.includes("profile.email") && sql.includes("WHERE u.ID IN")) {
          return {
            all: () => [
              {
                user_id: "U_APPLICANT",
                username: "jane.writer",
                real_name: "Jane Writer",
                display_name: null,
                profile_name: null,
                email: "jane.writer@example.com",
              },
            ],
          };
        }
        if (sql.includes("profile.email") && sql.includes("WHERE u.ID IN (")) {
          return {
            all: () => [
              {
                user_id: "U_APPLICANT",
                email: "jane.writer@example.com",
              },
            ],
          };
        }
        if (sql.includes("$.profile.email")) {
          return {
            all: () => [
              {
                user_id: "U_APPLICANT",
                email: "jane.writer@example.com",
              },
            ],
          };
        }
        throw new Error(`Unexpected SQL: ${sql.slice(0, 60)}`);
      },
    };

    const matched = resolveApplicantSlackUserIds({
      userId: "fleet-jane",
      email: "jane.writer@example.com",
      displayName: "Jane Writer",
      db: db as never,
      channelRosterUserIds: ["U_APPLICANT"],
      channelMemberRows: [],
    });

    expect(matched).toEqual(["U_APPLICANT"]);
  });

  it("matches applicants when only the email local part matches the Slack username", () => {
    const db = {
      prepare(sql: string) {
        if (sql.includes("WHERE u.ID IN")) {
          return {
            all: () => [
              {
                user_id: "U_APPLICANT",
                username: "janewriter",
                real_name: null,
                display_name: null,
                profile_name: null,
                email: null,
              },
            ],
          };
        }
        if (sql.includes("$.profile.email")) {
          return { all: () => [] };
        }
        throw new Error(`Unexpected SQL: ${sql.slice(0, 60)}`);
      },
    };

    const matched = resolveApplicantSlackUserIds({
      userId: "fleet-jane",
      email: "jane.writer@example.com",
      displayName: "Jane Writer",
      db: db as never,
      channelRosterUserIds: ["U_APPLICANT"],
      channelMemberRows: [],
    });

    expect(matched).toEqual(["U_APPLICANT"]);
  });

  it("always includes manual Slack user ids even when automatic matching fails", () => {
    const db = {
      prepare() {
        return { all: () => [] };
      },
    };

    const matched = resolveApplicantSlackUserIds({
      userId: "fleet-unknown",
      email: null,
      displayName: "Unknown Applicant",
      manualSlackUserIds: ["<@U0MANUAL>", "U0MANUAL"],
      db: db as never,
      channelRosterUserIds: [],
      channelMemberRows: [],
    });

    expect(matched).toEqual(["U0MANUAL"]);
  });
});
