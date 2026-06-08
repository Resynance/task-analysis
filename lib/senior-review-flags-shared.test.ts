import { describe, expect, it } from "vitest";
import {
  collectSeniorReviewFlagTaskIdsForPerson,
  collectSeniorReviewFlagWriters,
  isSeniorReviewFlagTryoutsTask,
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
          task_project_target: { project: { name: "Demo project", project_key: "demo" } },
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
        projectKey: "demo",
        envKey: "env-a",
        promptPreview: "Hello world",
      },
    });
  });

  it("drops flags for tryouts project tasks", () => {
    const row = normalizeSeniorReviewFlagRow(
      {
        id: "flag-tryouts",
        task_id: "task-tryouts",
        reason: "ai_generated",
        created_at: "2026-06-01T12:00:00.000Z",
        task: {
          id: "task-tryouts",
          key: "TASK-TRYOUTS",
          task_project_target: {
            project: { name: "Tryouts", project_key: "tryouts" },
          },
        },
      },
      "pending",
    );

    expect(row).toBeNull();
  });

  it("drops flags for Fleet Tryouts cohort tasks", () => {
    const row = normalizeSeniorReviewFlagRow(
      {
        id: "flag-fleet-tryouts",
        task_id: "task-fleet-tryouts",
        reason: "other",
        created_at: "2026-06-05T17:45:30.756236+00:00",
        task: {
          id: "task-fleet-tryouts",
          key: "task_puuhdztwth_1780666174244_cmu2kxjqp",
          task_lifecycle_status: "discarded",
          task_project_target: {
            project: { name: "Fleet Tryouts June" },
          },
          eval_task_versions: [{ prompt: "Sample prompt", env_key: "quickbooks" }],
        },
      },
      "pending",
    );

    expect(row).toBeNull();
  });
});

describe("isSeniorReviewFlagTryoutsTask", () => {
  it("matches project_key and project name slug", () => {
    expect(
      isSeniorReviewFlagTryoutsTask({
        projectKey: "tryouts",
        projectName: "Tryouts",
      }),
    ).toBe(true);
    expect(
      isSeniorReviewFlagTryoutsTask({
        projectKey: null,
        projectName: "Tryouts",
      }),
    ).toBe(true);
    expect(
      isSeniorReviewFlagTryoutsTask({
        projectKey: "finance",
        projectName: "Finance",
      }),
    ).toBe(false);
  });

  it("matches Fleet tryout cohort project names", () => {
    expect(
      isSeniorReviewFlagTryoutsTask({
        projectKey: null,
        projectName: "Fleet Tryouts June",
      }),
    ).toBe(true);
    expect(
      isSeniorReviewFlagTryoutsTask({
        projectKey: null,
        projectName: "Fleet Tryouts April 29th",
      }),
    ).toBe(true);
    expect(
      isSeniorReviewFlagTryoutsTask({
        projectKey: "quickbooks",
        projectName: "Finance Long-Horizon",
      }),
    ).toBe(false);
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

  it("excludes tryouts tasks from all buckets", () => {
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
            task: {
              id: "t1",
              key: "K1",
              task_project_target: { project: { project_key: "tryouts" } },
            },
          },
          {
            id: "f2",
            task_id: "t2",
            reason: "other",
            created_at: "2026-06-01T00:00:00.000Z",
            task: {
              id: "t2",
              key: "K2",
              task_project_target: { project: { project_key: "finance" } },
            },
          },
        ],
        totalCount: 2,
      },
      confirmed: { flags: [], totalCount: 0 },
      dismissed: { flags: [], totalCount: 0 },
    });

    expect(snapshot?.pending.flags).toHaveLength(1);
    expect(snapshot?.pending.flags[0]?.task.key).toBe("K2");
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
  reason?: string;
  reasonLabel?: string;
}) {
  const reason = input.reason ?? "ai_generated";
  const reasonLabel =
    input.reasonLabel ??
    (reason === "ai_generated" ? "AI generated" : reason.replace(/_/g, " "));
  return {
    id: input.id,
    taskId: `task-${input.id}`,
    status: input.status,
    reason,
    reasonLabel,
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
      projectKey: "demo",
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
    expect(writers[0]?.relevantTaskIds).toEqual(["TASK-f1", "TASK-f2"]);
  });

  it("filters writers by flag reason", () => {
    const snapshot = makeSnapshot({
      pending: {
        totalCount: 3,
        flags: [
          makeFlag({ id: "f1", status: "pending", creatorId: "u1", creatorEmail: "a@example.com" }),
          makeFlag({
            id: "f2",
            status: "pending",
            creatorId: "u2",
            creatorEmail: "b@example.com",
            reason: "repeatedly_ignores_qa_feedback",
            reasonLabel: "Repeatedly ignores QA feedback",
          }),
          makeFlag({ id: "f3", status: "pending", creatorId: "u1", creatorEmail: "a@example.com" }),
        ],
      },
    });

    const writers = collectSeniorReviewFlagWriters(snapshot, ["pending"], {
      reasons: ["ai_generated"],
    });
    expect(writers).toHaveLength(1);
    expect(writers[0]?.creatorId).toBe("u1");
    expect(writers[0]?.flagCount).toBe(2);
    expect(writers[0]?.relevantTaskIds).toEqual(["TASK-f1", "TASK-f3"]);
  });
});

describe("collectSeniorReviewFlagTaskIdsForPerson", () => {
  it("collects task ids for QA flagger", () => {
    const snapshot = makeSnapshot({
      pending: {
        totalCount: 1,
        flags: [
          makeFlag({ id: "f1", status: "pending", creatorId: "u1", creatorEmail: "w@example.com" }),
        ],
      },
    });

    const ids = collectSeniorReviewFlagTaskIdsForPerson(
      snapshot,
      { id: "qa-1", email: "qa@example.com" },
      "qa_flagger",
      ["pending"],
    );
    expect(ids).toEqual(["TASK-f1"]);
  });
});
