import { describe, expect, it } from "vitest";
import { filterMessagesSince, maxMessageTs } from "@/lib/openclaw-issue-tracker-messages";
import type { WeeklySlackMessageRow } from "@/lib/weekly-slack-summary-messages";

function msg(ts: number): WeeklySlackMessageRow {
  return {
    id: ts,
    ts,
    userId: "U1",
    text: `message ${ts}`,
    threadTs: null,
    parentId: null,
  };
}

describe("filterMessagesSince", () => {
  it("returns all messages when since is 0", () => {
    const messages = [msg(1), msg(2), msg(3)];
    expect(filterMessagesSince(messages, 0)).toEqual(messages);
  });

  it("returns only messages strictly after sinceTsExclusive", () => {
    const messages = [msg(1), msg(2), msg(3)];
    expect(filterMessagesSince(messages, 2)).toEqual([msg(3)]);
  });
});

describe("maxMessageTs", () => {
  it("returns 0 for empty list", () => {
    expect(maxMessageTs([])).toBe(0);
  });

  it("returns highest ts", () => {
    expect(maxMessageTs([msg(1), msg(5), msg(3)])).toBe(5);
  });
});
