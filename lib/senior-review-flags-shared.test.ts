import { describe, expect, it } from "vitest";
import {
  collectSeniorReviewFlagWriters,
  normalizeSeniorReviewFlagRow,
  normalizeSeniorReviewFlagsSnapshot,
  seniorReviewFlagReasonLabel,
} from "@/lib/senior-review-flags-shared";
import type { SeniorReviewFlagsSnapshot } from "@/lib/senior-review-flags-types";

describe("seniorReviewFlagReasonLabel", () => {
  it("maps known Fleet reasons", () => {
    expect(seniorReviewFlagReasonLabel("ai_generated")).toBe("AI generated");
    expect(seniorReviewFlagReasonLabel("possible_duplicate")).toBe(
      "Possible duplicate",
    );
  });
});

describe("normalizeSeniorReviewFlagRow", () => {
  it("normalizes a minimal Fleet flag payload", () => {
    const row = normalizeSeniorReviewFlagRow(
      {
        id: "flag-1",
        task_id: "task-1",
        reason: "ai_generated",
        note: "Looks synthetic",
        created_at: "2026-06-01T12:00:00.000Z",
        flagger: { id: "u1", full_name: "QA One", email: "qa@example.com" },
        task: {
          id: "task-1",
          key: "TASK-ABC",
          task_lifecycle_status: "in_review",
          creator: { full_name: "Writer", email: "w@example.com" },
          task_project_target: { project: { name: "Demo project" } },
          eval_task_versions: [{ env_key: "env-a", prompt: "Hello world" }],
        },
      },
      "pending",
    );

    expect(row).toMatchObject({
      id: "flag-1",
      reasonLabel: "AI generated",
      note: "Looks synthetic",
      task: {
        key: "TASK-ABC",
        projectName: "Demo project",
        envKey: "env-a",
        promptPreview: "Hello world",
      },
    });
  });
});

describe("normalizeSeniorReviewFlagsSnapshot", () => {
  it("builds buckets per status", () => {
    const snapshot = normalizeSeniorReviewFlagsSnapshot({
      fetchedAtIso: "2026-06-01T00:00:00.000Z",
      teamIds: ["team-a"],
      pending: {
        flags: [
          {
            id: "f1",
            task_id: "t1",
            reason: "other",
            created_at: "2026-06-01T00:00:00.000Z",
            task: { id: "t1", key: "K1" },
          },
        ],
        totalCount: 1,
      },
      confirmed: { flags: [], totalCount: 0 },
      dismissed: { flags: [], totalCount: 0 },
    });

    expect(snapshot?.pending.flags).toHaveLength(1);
    expect(snapshot?.pending.totalCount).toBe(1);
  });
});

function makeSnapshot(
  overrides: Partial<SeniorReviewFlagsSnapshot> = {},
): SeniorReviewFlagsSnapshot {
  return {
    fetchedAtIso: "2026-06-01T00:00:00.000Z",
    source: "test",
    teamIds: [],
    pending: { flags: [], totalCount: 0 },
    confirmed: { flags: [], totalCount: 0 },
    dismissed: { flags: [], totalCount: 0 },
    ...overrides,
  };
}

function makeFlag(input: {
  id: string;
  status: "pending" | "confirmed" | "dismissed";
  creatorId?: string;
  creatorEmail?: string;
}) {
  return {
    id: input.id,
    taskId: `task-${input.id}`,
    status: input.status,
    reason: "ai_generated",
    reasonLabel: "AI generated",
    note: null,
    resolution: null,
    resolutionNote: null,
    createdAtIso: "2026-06-01T00:00:00.000Z",
    resolvedAtIso: null,
    flagger: { id: "qa-1", fullName: "QA", email: "qa@example.com" },
    resolver: null,
    task: {
      id: `task-${input.id}`,
      key: `TASK-${input.id}`,
      lifecycleStatus: "in_review",
      projectName: "Demo",
      envKey: "env-a",
      promptPreview: "Hello",
      creator: {
        id: input.creatorId ?? null,
        fullName: "Writer",
        email: input.creatorEmail ?? null,
      },
    },
  };
}

describe("collectSeniorReviewFlagWriters", () => {
  it("dedupes writers across flags", () => {
    const snapshot = makeSnapshot({
      pending: {
        totalCount: 2,
        flags: [
          makeFlag({ id: "f1", status: "pending", creatorId: "u1", creatorEmail: "w@example.com" }),
          makeFlag({ id: "f2", status: "pending", creatorId: "u1", creatorEmail: "w@example.com" }),
        ],
      },
    });

    const writers = collectSeniorReviewFlagWriters(snapshot, ["pending"]);
    expect(writers).toHaveLength(1);
    expect(writers[0]?.flagCount).toBe(2);
  });
});
