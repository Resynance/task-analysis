import { describe, expect, it } from "vitest";
import {
  filterMessagesInWindow,
  formatWeeklySlackTranscript,
  type WeeklySlackMessageRow,
} from "@/lib/weekly-slack-summary-messages";

function msg(ts: number, userId: string, text: string): WeeklySlackMessageRow {
  return {
    id: ts,
    ts,
    userId,
    text,
    threadTs: null,
    parentId: null,
  };
}

describe("weekly-slack-summary-messages", () => {
  it("filters messages to a unix window", () => {
    const rows = [
      msg(100, "U1", "a"),
      msg(200, "U1", "b"),
      msg(300, "U2", "c"),
    ];
    expect(filterMessagesInWindow(rows, 150, 250)).toEqual([rows[1]]);
  });

  it("formats transcript and truncates message count", () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      msg(1_700_000_000 + i, "U1", `line ${i}`),
    );
    const labels = new Map([["U1", "Alice"]]);
    const { transcript, truncated, includedCount } = formatWeeklySlackTranscript(
      rows,
      labels,
      { maxMessages: 3 },
    );
    expect(truncated).toBe(true);
    expect(includedCount).toBe(3);
    expect(transcript).toContain("Alice");
    expect(transcript).toContain("line 4");
    expect(transcript).not.toContain("line 0");
  });
});
