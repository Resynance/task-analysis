import { describe, expect, it } from "vitest";
import {
  applyManualIssueOverrides,
  buildManualIssue,
  ensureUniqueIssueId,
  mergeIssueUpdate,
} from "@/lib/openclaw-issue-tracker-overrides";
import type { OpenclawTrackedIssue } from "@/lib/openclaw-issue-tracker-types";

function issue(
  partial: Partial<OpenclawTrackedIssue> & Pick<OpenclawTrackedIssue, "id" | "title">,
): OpenclawTrackedIssue {
  return {
    description: "desc",
    status: "open",
    reportedAtIso: null,
    lastUpdatedAtIso: null,
    reportedBy: null,
    sourceMessageTs: [],
    notes: null,
    ...partial,
  };
}

describe("applyManualIssueOverrides", () => {
  it("keeps locked status when Slack changes it", () => {
    const prior = [
      issue({
        id: "export-timeout",
        title: "Export timeout",
        status: "resolved",
        statusLocked: true,
      }),
    ];
    const slack = [
      issue({
        id: "export-timeout",
        title: "Export timeout",
        status: "open",
      }),
    ];
    const merged = applyManualIssueOverrides(prior, slack);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.status).toBe("resolved");
    expect(merged[0]!.statusLocked).toBe(true);
  });

  it("preserves manual-only issues omitted by Slack", () => {
    const prior = [
      issue({
        id: "manual-bug",
        title: "Manual bug",
        manualOrigin: true,
        statusLocked: true,
      }),
    ];
    const merged = applyManualIssueOverrides(prior, []);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.id).toBe("manual-bug");
  });
});

describe("mergeIssueUpdate", () => {
  it("locks status after a manual status change", () => {
    const updated = mergeIssueUpdate(
      issue({ id: "a", title: "A", status: "open" }),
      { status: "resolved" },
    );
    expect(updated.status).toBe("resolved");
    expect(updated.statusLocked).toBe(true);
  });
});

describe("buildManualIssue", () => {
  it("marks manual issues as locked", () => {
    const created = buildManualIssue({
      id: "new-bug",
      title: "New bug",
      description: "Something broke",
      status: "open",
    });
    expect(created.manualOrigin).toBe(true);
    expect(created.statusLocked).toBe(true);
  });
});

describe("ensureUniqueIssueId", () => {
  it("suffixes duplicates", () => {
    expect(ensureUniqueIssueId("foo", new Set(["foo"]))).toBe("foo-2");
  });
});
