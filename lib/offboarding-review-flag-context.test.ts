import { describe, expect, it } from "vitest";
import { offboardingReviewFlagContextFromPerson } from "@/lib/offboarding-review-flag-context";
import { formatSeniorReviewFlagImportBlocks } from "@/lib/offboarding-review-senior-flag-notes";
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

describe("offboardingReviewFlagContextFromPerson", () => {
  it("parses structured senior review import blocks", () => {
    const blocks = formatSeniorReviewFlagImportBlocks([sampleFlag()]);
    const context = offboardingReviewFlagContextFromPerson({
      notes: `Senior review flags import: 1 flag (pending).\n\n${blocks}\n\nFlagged tasks: task_hzvdi. Snapshot 2026-06-01.`,
      source: "Manual",
      conclusion: null,
      relevantTaskIds: ["task_hzvdi"],
    });

    expect(context.reason).toBe("Possible duplicate");
    expect(context.flaggedBy).toBe("Jay Chahal");
    expect(context.reviewerNotes).toContain("I just QA'd a task today");
    expect(context.seniorFlagDetails).toEqual([
      {
        reason: "Possible duplicate",
        flaggedBy: "Jay Chahal",
        reviewerNote:
          "I just QA'd a task today that started exactly the same as this one.",
      },
    ]);
    expect(context.flaggedTaskIds).toEqual(["task_hzvdi"]);
  });

  it("parses senior review import notes and task ids", () => {
    const context = offboardingReviewFlagContextFromPerson({
      notes:
        "Senior review flags import: 2 flags (pending). Reasons: AI generated; Possible duplicate. Flagged tasks: TASK-foo, TASK-bar. Snapshot 2026-06-01.",
      source: "Manual",
      conclusion: null,
      relevantTaskIds: ["TASK-foo", "TASK-bar"],
    });

    expect(context.reason).toBe("AI generated; Possible duplicate");
    expect(context.flaggedTaskIds).toEqual(["TASK-foo", "TASK-bar"]);
  });

  it("parses legacy Flagged by import notes with flagger and task suffix", () => {
    const context = offboardingReviewFlagContextFromPerson({
      notes:
        "Senior review flags import: 1 flag (pending). Flagged by: QA Reviewer (qa@example.com): AI generated (task TASK-ABC). Flagged tasks: TASK-ABC. Snapshot 2026-01-01T00:00:00.000Z.",
      source: "Manual",
      conclusion: null,
      relevantTaskIds: ["TASK-ABC"],
    });

    expect(context.reason).toBe("AI generated");
    expect(context.flaggedTaskIds).toEqual(["TASK-ABC"]);
  });

  it("dedupes repeated Flagged by reasons", () => {
    const context = offboardingReviewFlagContextFromPerson({
      notes:
        "Senior review flags import: 2 flags (pending). Flagged by: QA One (qa1@example.com): AI generated (task TASK-1); QA Two (qa2@example.com): AI generated (task TASK-2). Snapshot 2026-01-01.",
      source: "Manual",
      conclusion: null,
      relevantTaskIds: [],
    });

    expect(context.reason).toBe("AI generated");
  });

  it("falls back to conclusion and machine source keys", () => {
    expect(
      offboardingReviewFlagContextFromPerson({
        notes: null,
        source: "ai_generated",
        conclusion: null,
        relevantTaskIds: ["TASK-1"],
      }).reason,
    ).toBe("AI generated");

    expect(
      offboardingReviewFlagContextFromPerson({
        notes: null,
        source: "csv",
        conclusion: "Repeatedly ignores QA feedback",
        relevantTaskIds: [],
      }).reason,
    ).toBe("Repeatedly ignores QA feedback");
  });
});
