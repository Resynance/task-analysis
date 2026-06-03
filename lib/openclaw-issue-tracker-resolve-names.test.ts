import { describe, expect, it } from "vitest";
import { resolveOpenclawIssueReporterNames } from "@/lib/openclaw-issue-tracker-resolve-names";
import type { OpenclawTrackedIssue } from "@/lib/openclaw-issue-tracker-types";

function issue(reportedBy: string | null): OpenclawTrackedIssue {
  return {
    id: "test",
    title: "Test",
    description: "Desc",
    status: "open",
    reportedAtIso: null,
    lastUpdatedAtIso: null,
    reportedBy,
    sourceMessageTs: [],
    notes: null,
  };
}

describe("resolveOpenclawIssueReporterNames", () => {
  it("resolves slack ids in reportedBy", () => {
    const names = new Map([["U12345678", "Alice Writer"]]);
    const out = resolveOpenclawIssueReporterNames([issue("U12345678")], names);
    expect(out[0]!.reportedBy).toBe("Alice Writer");
  });
});
