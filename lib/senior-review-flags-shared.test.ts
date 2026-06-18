import { describe, expect, it } from "vitest";
import {
  attachFleetFeedbackCountsToFlaggers,
  collectSeniorReviewFlagFlaggers,
  collectSeniorReviewFlagTaskIdsForPerson,
  collectSeniorReviewFlagWriters,
  feedbackCountForSeniorReviewPerson,
  isSeniorReviewFlagTryoutsTask,
  normalizeSeniorReviewFlagRow,
  normalizeSeniorReviewFlagsSnapshot,
  seniorReviewFlagReasonLabel,
  seniorReviewFlaggerFlagRatePercent,
  sortSeniorReviewFlagFlaggers,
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
  flaggerId?: string;
  flaggerEmail?: string;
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
    flagger: {
      id: input.flaggerId ?? "qa-1",
      fullName: "QA",
      email: input.flaggerEmail ?? "qa@example.com",
    },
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

describe("collectSeniorReviewFlagFlaggers", () => {
  it("aggregates flag counts by flagger across statuses", () => {
    const snapshot = makeSnapshot({
      pending: {
        totalCount: 1,
        flags: [makeFlag({ id: "f1", status: "pending", flaggerId: "qa-1" })],
      },
      confirmed: {
        totalCount: 2,
        flags: [
          makeFlag({ id: "f2", status: "confirmed", flaggerId: "qa-1" }),
          makeFlag({ id: "f3", status: "confirmed", flaggerId: "qa-2", flaggerEmail: "qa2@example.com" }),
        ],
      },
    });

    const flaggers = collectSeniorReviewFlagFlaggers(snapshot);
    expect(flaggers).toHaveLength(2);
    expect(flaggers[0]).toMatchObject({
      flaggerId: "qa-1",
      flagCount: 2,
      pendingCount: 1,
      confirmedCount: 1,
      dismissedCount: 0,
    });
  });
});

describe("attachFleetFeedbackCountsToFlaggers", () => {
  it("merges cached Fleet feedback counts by flagger id", () => {
    const flaggers = collectSeniorReviewFlagFlaggers(
      makeSnapshot({
        pending: {
          totalCount: 1,
          flags: [makeFlag({ id: "f1", status: "pending", flaggerId: "qa-1" })],
        },
      }),
    );
    const merged = attachFleetFeedbackCountsToFlaggers(flaggers, {
      "qa-1": { feedbackCount: 120, fetchedAtIso: "2026-06-01T00:00:00.000Z" },
    });
    expect(merged[0]?.feedbackCount).toBe(120);
    expect(merged[0]?.feedbackFetchedAtIso).toBe("2026-06-01T00:00:00.000Z");
    expect(merged[0]?.flagRatePercent).toBe(0.8);
  });
});

describe("seniorReviewFlaggerFlagRatePercent", () => {
  it("returns flags divided by feedback as a percentage", () => {
    expect(seniorReviewFlaggerFlagRatePercent(15, 120)).toBe(12.5);
    expect(seniorReviewFlaggerFlagRatePercent(1, 3)).toBe(33.3);
  });

  it("returns null when feedback is missing or zero", () => {
    expect(seniorReviewFlaggerFlagRatePercent(5, null)).toBeNull();
    expect(seniorReviewFlaggerFlagRatePercent(5, 0)).toBeNull();
  });
});

describe("sortSeniorReviewFlagFlaggers", () => {
  const rows = attachFleetFeedbackCountsToFlaggers(
    [
      {
        flaggerId: "a",
        fullName: "Alice",
        email: "alice@example.com",
        flagCount: 5,
        pendingCount: 1,
        confirmedCount: 3,
        dismissedCount: 1,
      },
      {
        flaggerId: "b",
        fullName: "Bob",
        email: "bob@example.com",
        flagCount: 10,
        pendingCount: 2,
        confirmedCount: 6,
        dismissedCount: 2,
      },
    ],
    {
      a: { feedbackCount: 100, fetchedAtIso: "2026-06-01T00:00:00.000Z" },
      b: { feedbackCount: 50, fetchedAtIso: "2026-06-01T00:00:00.000Z" },
    },
  );

  it("sorts by flag count descending by default", () => {
    const sorted = sortSeniorReviewFlagFlaggers(rows, "flagCount", "desc");
    expect(sorted.map((row) => row.fullName)).toEqual(["Bob", "Alice"]);
  });

  it("sorts by flagger name ascending", () => {
    const sorted = sortSeniorReviewFlagFlaggers(rows, "flagger", "asc");
    expect(sorted.map((row) => row.fullName)).toEqual(["Alice", "Bob"]);
  });

  it("sorts by flag rate and puts missing values last", () => {
    const withMissing = attachFleetFeedbackCountsToFlaggers(
      [
        {
          flaggerId: "c",
          fullName: "Carol",
          email: "carol@example.com",
          flagCount: 1,
          pendingCount: 1,
          confirmedCount: 0,
          dismissedCount: 0,
        },
        ...rows,
      ],
      {
        a: { feedbackCount: 100, fetchedAtIso: "2026-06-01T00:00:00.000Z" },
        b: { feedbackCount: 50, fetchedAtIso: "2026-06-01T00:00:00.000Z" },
      },
    );
    const sorted = sortSeniorReviewFlagFlaggers(withMissing, "flagRatePercent", "desc");
    expect(sorted[0]?.fullName).toBe("Bob");
    expect(sorted.at(-1)?.fullName).toBe("Carol");
  });
});

describe("feedbackCountForSeniorReviewPerson", () => {
  it("looks up feedback count by Fleet user id", () => {
    expect(
      feedbackCountForSeniorReviewPerson(
        { "id:qa-1": 42 },
        { id: "qa-1", email: "qa@example.com" },
      ),
    ).toBe(42);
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
