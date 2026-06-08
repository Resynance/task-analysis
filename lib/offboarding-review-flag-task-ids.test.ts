import { describe, expect, it } from "vitest";
import {
  enrichOffboardingAddedUsersWithFlagTaskIds,
  resolveRelevantTaskIdsForAddedUser,
} from "@/lib/offboarding-review-flag-task-ids";
import type { OffboardingReviewAddedUserEntry } from "@/lib/offboarding-review-added-users";
import type { SeniorReviewFlagsSnapshot } from "@/lib/senior-review-flags-types";

function makeSnapshot(): SeniorReviewFlagsSnapshot {
  return {
    fetchedAtIso: "2026-06-01T00:00:00.000Z",
    source: null,
    teamIds: [],
    pending: {
      totalCount: 1,
      flags: [
        {
          id: "flag-1",
          taskId: "eval-1",
          status: "pending",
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
            id: "task-uuid-1",
            key: "TASK-abc",
            lifecycleStatus: null,
            projectName: null,
            envKey: null,
            promptPreview: null,
            creator: {
              id: "writer-1",
              fullName: "Writer",
              email: "writer@example.com",
            },
          },
        },
      ],
    },
    confirmed: { totalCount: 0, flags: [] },
    dismissed: { totalCount: 0, flags: [] },
  };
}

describe("offboarding-review-flag-task-ids", () => {
  it("pulls task ids from snapshot for flag import entries", () => {
    const entry: OffboardingReviewAddedUserEntry = {
      userId: "writer-1",
      email: "writer@example.com",
      displayName: "Writer",
      addedAtIso: "2026-06-01T00:00:00.000Z",
      notes: "Senior review flags import: 1 flag (pending). Snapshot 2026-06-01.",
      relevantTaskIds: [],
    };

    const ids = resolveRelevantTaskIdsForAddedUser(
      entry,
      "task_writers",
      makeSnapshot(),
    );
    expect(ids).toEqual(["TASK-abc"]);
  });

  it("parses task ids from import notes when snapshot is missing", () => {
    const entry: OffboardingReviewAddedUserEntry = {
      userId: "writer-1",
      email: "writer@example.com",
      displayName: "Writer",
      addedAtIso: "2026-06-01T00:00:00.000Z",
      notes:
        "Senior review flags import (flagged task author). Flagged tasks: TASK-foo, TASK-bar. Snapshot 2026-06-01.",
      relevantTaskIds: [],
    };

    const ids = resolveRelevantTaskIdsForAddedUser(entry, "task_writers", null);
    expect(ids).toEqual(["TASK-foo", "TASK-bar"]);
  });

  it("keeps stored task ids when present", () => {
    const entry: OffboardingReviewAddedUserEntry = {
      userId: "writer-1",
      email: "writer@example.com",
      displayName: "Writer",
      addedAtIso: "2026-06-01T00:00:00.000Z",
      notes: "Senior review flags import.",
      relevantTaskIds: ["TASK-stored"],
    };

    const ids = resolveRelevantTaskIdsForAddedUser(
      entry,
      "task_writers",
      makeSnapshot(),
    );
    expect(ids).toEqual(["TASK-stored"]);
  });

  it("enriches added user entries", () => {
    const enriched = enrichOffboardingAddedUsersWithFlagTaskIds(
      [
        {
          userId: "writer-1",
          email: "writer@example.com",
          displayName: "Writer",
          addedAtIso: "2026-06-01T00:00:00.000Z",
          notes: "Senior review flags import: 1 flag.",
          relevantTaskIds: [],
        },
      ],
      "task_writers",
      makeSnapshot(),
    );
    expect(enriched[0]?.relevantTaskIds).toEqual(["TASK-abc"]);
  });
});
