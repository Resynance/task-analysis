import { describe, expect, it } from "vitest";

import {
  formatDateJoinedLabel,
  mergeSpreadsheetRow,
  parseSpreadsheetJoinDate,
  parseSpreadsheetRows,
  slackChannelNamesForEmail,
} from "./sync-pod-spreadsheet";
import type { MentoringChannelMemberRow } from "@/lib/slackdump-mentoring-export";

describe("sync-pod-spreadsheet", () => {
  it("parses M/D/YY dates and ignores cohort markers", () => {
    expect(parseSpreadsheetJoinDate("3/19/26")).toBe("2026-03-19");
    expect(parseSpreadsheetJoinDate("5/18/26")).toBe("2026-05-18");
    expect(parseSpreadsheetJoinDate("1")).toBeNull();
    expect(parseSpreadsheetJoinDate("")).toBeNull();
  });

  it("formats join labels for Fleet export shape", () => {
    expect(formatDateJoinedLabel("2026-03-19")).toBe("Mar 19, 2026");
  });

  it("parses positional pod,name,email rows without a header", () => {
    const csv = [
      "1,,bsalata@ameritech.net",
      "1,Kim DeMatteo,kdpd945@gmail.com",
      "2,,bob@example.com",
    ].join("\n");
    const rows = parseSpreadsheetRows(csv);
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.email === "bsalata@ameritech.net")?.podNumber).toBe(1);
    expect(rows.find((r) => r.email === "kdpd945@gmail.com")?.name).toBe("Kim DeMatteo");
    expect(rows.find((r) => r.email === "bob@example.com")?.podNumber).toBe(2);
  });

  it("keeps pod number when merging duplicate emails", () => {
    const csv = [
      "Join Date,Pod Number,Name,Email",
      "3/19/26,3,With Pod,alice@example.com",
      "5/18/26,,No Pod,alice@example.com",
    ].join("\n");
    const rows = parseSpreadsheetRows(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.podNumber).toBe(3);
    expect(rows[0]!.joinDateIso).toBe("2026-05-18");
  });

  it("mergeSpreadsheetRow never clears an assigned pod", () => {
    const existing = {
      email: "a@b.com",
      name: "A",
      podNumber: 2,
      joinDateIso: "2026-01-01",
      joinDateRaw: "1/1/26",
    };
    const candidate = {
      email: "a@b.com",
      name: "B",
      podNumber: null,
      joinDateIso: "2026-02-01",
      joinDateRaw: "2/1/26",
    };
    expect(mergeSpreadsheetRow(existing, candidate).podNumber).toBe(2);
    expect(mergeSpreadsheetRow(candidate, existing).podNumber).toBe(2);
  });

  it("resolves slack channels by email or username local part", () => {
    const slackRows: MentoringChannelMemberRow[] = [
      {
        channelId: "C1",
        channelName: "ext-fleet-mentoring-1-promptonauts",
        userId: "U1",
        slackUsername: "alice",
        realName: null,
        email: null,
      },
      {
        channelId: "C2",
        channelName: "ext-fleet-mentoring-2-let-us-cook",
        userId: "U2",
        slackUsername: "bob",
        realName: null,
        email: "bob@example.com",
      },
    ];
    expect(slackChannelNamesForEmail("alice@example.com", slackRows)).toEqual([
      "ext-fleet-mentoring-1-promptonauts",
    ]);
    expect(slackChannelNamesForEmail("bob@example.com", slackRows)).toEqual([
      "ext-fleet-mentoring-2-let-us-cook",
    ]);
  });
});
