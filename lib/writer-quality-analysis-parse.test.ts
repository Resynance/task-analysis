import { describe, expect, it } from "vitest";
import { parseFlaggedWritersFromChannelMessages } from "@/lib/writer-quality-analysis-parse";
import type { WeeklySlackMessageRow } from "@/lib/weekly-slack-summary-messages";

function msg(
  id: number,
  ts: number,
  text: string,
): WeeklySlackMessageRow {
  return {
    id,
    ts,
    userId: "U_BOT",
    text,
    threadTs: null,
    parentId: null,
  };
}

describe("writer-quality-analysis-parse", () => {
  const sinceSec = Date.parse("2026-05-14T00:00:00.000Z") / 1000;

  it("extracts flagged writers by email from alert messages", () => {
    const flags = parseFlaggedWritersFromChannelMessages(
      [
        msg(
          1,
          sinceSec + 100,
          "Writer quality alert — Writer: Ada Lovelace (ada@example.com) — poor task rate",
        ),
        msg(2, sinceSec + 200, "Random chat about lunch"),
      ],
      { sinceSec },
    );

    expect(flags).toHaveLength(1);
    expect(flags[0]?.email).toBe("ada@example.com");
    expect(flags[0]?.events).toHaveLength(1);
  });

  it("extracts writers from Repeat-QA Monitor title lines", () => {
    const flags = parseFlaggedWritersFromChannelMessages(
      [
        msg(
          1,
          sinceSec + 100,
          "Writer quality alert — Henry Gardiner\n*Contact:* `henrygdnr@gmail.com`\nhttps://fleetai.com/dashboard/data/experts/c0b33fd1-7a38-4fe6-9b1e-8279dc63f4da",
        ),
        msg(2, sinceSec + 150, "6 triggering task(s)"),
      ],
      { sinceSec },
    );

    expect(flags).toHaveLength(1);
    expect(flags[0]?.email).toBe("henrygdnr@gmail.com");
    expect(flags[0]?.fleetUserId).toBe(
      "c0b33fd1-7a38-4fe6-9b1e-8279dc63f4da",
    );
    expect(flags[0]?.nameHint).toBeNull();
    expect(flags[0]?.events[0]?.nameHints).toContain("Henry Gardiner");
  });

  it("extracts flagged writers from alerts that only mention Slack user ids", () => {
    const flags = parseFlaggedWritersFromChannelMessages(
      [
        msg(
          1,
          sinceSec + 100,
          "<@U0A1MP150BG> <@U0A4DNF4FBN> Can one of you check on how many hours they worked?",
        ),
      ],
      { sinceSec },
    );

    expect(flags).toHaveLength(2);
    expect(flags.map((flag) => flag.slackUserId)).toEqual([
      "U0A1MP150BG",
      "U0A4DNF4FBN",
    ]);
    expect(flags[0]?.events[0]?.slackUserIds).toEqual([
      "U0A1MP150BG",
      "U0A4DNF4FBN",
    ]);
  });

  it("merges multiple alerts for the same email", () => {
    const flags = parseFlaggedWritersFromChannelMessages(
      [
        msg(1, sinceSec + 100, "Flagged writer: bob@example.com"),
        msg(2, sinceSec + 200, "Follow-up flag for bob@example.com"),
      ],
      { sinceSec },
    );

    expect(flags).toHaveLength(1);
    expect(flags[0]?.events).toHaveLength(2);
  });
});
