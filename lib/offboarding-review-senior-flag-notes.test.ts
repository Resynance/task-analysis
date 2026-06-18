import { describe, expect, it } from "vitest";
import {
  formatSeniorReviewFlagImportBlocks,
  parseSeniorReviewFlagImportBlocks,
} from "@/lib/offboarding-review-senior-flag-notes";
import type { SeniorReviewFlagRow } from "@/lib/senior-review-flags-types";

function sampleFlag(overrides: Partial<SeniorReviewFlagRow> = {}): SeniorReviewFlagRow {
  return {
    id: "flag-1",
    taskId: "task-1",
    status: "pending",
    reason: "possible_duplicate",
    reasonLabel: "Possible duplicate",
    note: "I just QA'd a task today that started exactly the same as this one.",
    resolution: null,
    resolutionNote: null,
    createdAtIso: "2026-01-01T00:00:00.000Z",
    resolvedAtIso: null,
    flagger: {
      id: "qa-1",
      fullName: "Jay Chahal",
      email: "jay@example.com",
    },
    resolver: null,
    task: {
      id: "task-1",
      key: "task_hzvdi406lr_n_1781601641704_qt5dukzh0",
      lifecycleStatus: "in_review",
      projectName: "Demo",
      projectKey: "demo",
      envKey: "env-a",
      promptPreview: "Sample prompt",
      creator: {
        id: "writer-1",
        fullName: "Milly Weng",
        email: "milly@example.com",
      },
    },
    ...overrides,
  };
}

describe("offboarding senior review flag notes", () => {
  it("formats and parses reason, flagger, and reviewer note", () => {
    const formatted = formatSeniorReviewFlagImportBlocks([sampleFlag()]);
    expect(formatted).toContain("Reason: Possible duplicate");
    expect(formatted).toContain("Flagged by: Jay Chahal");
    expect(formatted).toContain("Reviewer note:");
    expect(formatted).toContain("I just QA'd a task today");

    const notes = `Senior review flags import: 1 flag (pending).\n\n${formatted}\n\nFlagged tasks: task_hzvdi. Snapshot 2026-01-01.`;
    const parsed = parseSeniorReviewFlagImportBlocks(notes);

    expect(parsed).toEqual([
      {
        reason: "Possible duplicate",
        flaggedBy: "Jay Chahal",
        reviewerNote:
          "I just QA'd a task today that started exactly the same as this one.",
      },
    ]);
  });

  it("omits reviewer note line when empty", () => {
    const formatted = formatSeniorReviewFlagImportBlocks([
      sampleFlag({ note: null }),
    ]);
    expect(formatted).not.toContain("Reviewer note:");

    const parsed = parseSeniorReviewFlagImportBlocks(formatted);
    expect(parsed[0]?.reviewerNote).toBeNull();
  });
});
