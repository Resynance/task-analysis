import { describe, expect, it } from "vitest";
import {
  composeSlackUserLabel,
  extractSlackMentionLabelsFromText,
  extractSlackUserIdFromReference,
  extractSlackUserIdsFromText,
  formatSlackMemberLabel,
  loadSlackUserDisplayNamesEnriched,
  lookupSlackUserLabelsForSlackUsers,
  replaceSlackUserMentionsInText,
  resolveSlackUserReference,
  slackLabelIsUnresolvedId,
} from "@/lib/mentorship-slack-users";

describe("mentorship-slack-users", () => {
  it("prefers Slack profile over email", () => {
    const label = formatSlackMemberLabel({
      slackUserId: "U_ABC",
      email: "ada@example.com",
      slackDisplayNames: new Map([["U_ABC", "Ada Slack (@ada)"]]),
    });
    expect(label).toBe("Ada Slack (@ada)");
  });

  it("falls back to email then raw id", () => {
    expect(
      formatSlackMemberLabel({
        slackUserId: "U_ABC",
        email: null,
        slackDisplayNames: new Map([["U_ABC", "Pat (@pat)"]]),
      }),
    ).toBe("Pat (@pat)");
    expect(
      formatSlackMemberLabel({
        slackUserId: "U_X",
        email: "x@example.com",
        slackDisplayNames: new Map(),
      }),
    ).toBe("x@example.com");
  });

  it("ignores unresolved id labels in the display map", () => {
    expect(
      formatSlackMemberLabel({
        slackUserId: "U123",
        email: "person@example.com",
        slackDisplayNames: new Map([["U123", "U123"]]),
      }),
    ).toBe("person@example.com");
  });

  it("extracts mention labels from message text", () => {
    const map = extractSlackMentionLabelsFromText(
      "Ping <@U123ABC|Ada Lovelace> about the export",
    );
    expect(map.get("U123ABC")).toBe("Ada Lovelace");
  });

  it("extracts bare and labeled Slack mention ids from text", () => {
    expect(
      extractSlackUserIdsFromText(
        "<@U0A1MP150BG> <@U0A4DNF4FBN|Sam Lead> Can one of you check",
      ),
    ).toEqual(["U0A1MP150BG", "U0A4DNF4FBN"]);
  });

  it("looks up usernames for Slack ids from S_USER", () => {
    const db = {
      prepare(sql: string) {
        if (!sql.includes("WHERE u.ID IN")) {
          throw new Error(`Unexpected SQL: ${sql.slice(0, 40)}`);
        }
        return {
          all: () => [
            {
              user_id: "U0A1MP150BG",
              username: "alex.mentor",
              real_name: null,
              display_name: null,
              profile_name: null,
            },
          ],
        };
      },
    };

    const map = lookupSlackUserLabelsForSlackUsers(
      db as unknown as Parameters<typeof lookupSlackUserLabelsForSlackUsers>[0],
      ["U0A1MP150BG"],
    );
    expect(map.get("U0A1MP150BG")).toBe("@alex.mentor");
  });

  it("resolves raw ids and mention tokens", () => {
    const names = new Map([["U123ABC", "Ada Lovelace (@ada)"]]);
    expect(resolveSlackUserReference("U123ABC", names)).toBe("Ada Lovelace (@ada)");
    expect(resolveSlackUserReference("<@U123ABC|Ada Lovelace>", names)).toBe(
      "Ada Lovelace",
    );
  });

  it("replaces every mention token in free-form Slack text", () => {
    const names = new Map([
      ["U0A1MP150BG", "Alex Mentor (@alex)"],
      ["U0A4DNF4FBN", "Sam Lead (@sam)"],
    ]);
    expect(
      replaceSlackUserMentionsInText(
        "<@U0A1MP150BG> <@U0A4DNF4FBN> Can one of you check on how many hours",
        names,
      ),
    ).toBe("Alex Mentor (@alex) Sam Lead (@sam) Can one of you check on how many hours");
    expect(
      resolveSlackUserReference(
        "<@U0A1MP150BG> <@U0A4DNF4FBN> Can one of you check on how many hours",
        names,
      ),
    ).toBe("Alex Mentor (@alex) Sam Lead (@sam) Can one of you check on how many hours");
  });

  it("composeSlackUserLabel includes username when distinct", () => {
    expect(
      composeSlackUserLabel({
        userId: "U1",
        displayName: "Ada Lovelace",
        username: "ada",
      }),
    ).toBe("Ada Lovelace (@ada)");
  });

  it("composeSlackUserLabel omits username when it matches display name", () => {
    expect(
      composeSlackUserLabel({
        userId: "U1",
        displayName: "Ada",
        username: "ada_lovelace",
      }),
    ).toBe("Ada (@ada_lovelace)");
  });

  it("detects unresolved id labels", () => {
    expect(slackLabelIsUnresolvedId("U123ABC", "U123ABC")).toBe(true);
    expect(slackLabelIsUnresolvedId("Ada", "U123ABC")).toBe(false);
  });

  it("extractSlackUserIdFromReference parses mention tokens", () => {
    expect(extractSlackUserIdFromReference("<@U123ABC>")).toBe("U123ABC");
    expect(extractSlackUserIdFromReference("U123ABC")).toBe("U123ABC");
    expect(extractSlackUserIdFromReference("Ada Lovelace")).toBeNull();
  });
});

describe("loadSlackUserDisplayNamesEnriched", () => {
  it("fills names from message mention labels when S_USER is missing", () => {
    const db = {
      prepare(sql: string) {
        if (sql.includes("FROM S_USER")) {
          return {
            all: () => [],
          };
        }
        if (sql.includes("FROM MESSAGE")) {
          return {
            all: () => [
              {
                user_id: "U123ABC",
                text: "Heads up <@U999XYZ|Bob Builder>",
                display_name: null,
                real_name: null,
                profile_name: null,
              },
              {
                user_id: "U999XYZ",
                text: "Thanks",
                display_name: "Bob",
                real_name: null,
                profile_name: null,
              },
            ],
          };
        }
        if (sql.includes("profile.email") || sql.includes("WHERE u.ID IN")) {
          return { all: () => [] };
        }
        throw new Error(`Unexpected SQL: ${sql.slice(0, 40)}`);
      },
    };

    const map = loadSlackUserDisplayNamesEnriched(
      db as unknown as Parameters<typeof loadSlackUserDisplayNamesEnriched>[0],
      "C123",
    );
    expect(map.get("U999XYZ")).toBe("Bob Builder");
    expect(map.get("U123ABC")).toBeUndefined();
  });
});
