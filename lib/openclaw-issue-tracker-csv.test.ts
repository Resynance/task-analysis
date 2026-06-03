import { describe, expect, it } from "vitest";
import { openclawIssuesToCsv } from "@/lib/openclaw-issue-tracker-csv";
import type { OpenclawIssueStatus } from "@/lib/openclaw-issue-tracker-types";

describe("openclawIssuesToCsv", () => {
  it("exports issues with escaped fields", () => {
    const csv = openclawIssuesToCsv([
      {
        id: "export-timeout",
        title: "Export timeout",
        description: 'Fails after 5 minutes, says "retry"',
        status: "open" as OpenclawIssueStatus,
        reportedAtIso: "2024-03-09T10:00:00.000Z",
        lastUpdatedAtIso: null,
        reportedBy: "Alice",
        sourceMessageTs: ["1710000000.123"],
        notes: null,
        manualOrigin: true,
        statusLocked: true,
      },
    ]);

    expect(csv).toContain("id,title,description,status");
    expect(csv).toContain('"Fails after 5 minutes, says ""retry"""');
    expect(csv).toContain("manual_origin");
    expect(csv).toContain(",yes,yes");
  });
});
