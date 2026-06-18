import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/fleet-task-flags-api", () => ({
  fetchFleetTaskFlagsForStatus: vi.fn(),
  resolveFleetTaskFlag: vi.fn(),
}));

vi.mock("@/lib/senior-review-flags", () => ({
  refreshSeniorReviewFlagsFromFleet: vi.fn(),
}));

vi.mock("@/lib/senior-review-flags-config", () => ({
  loadSeniorReviewFlagsFleetConfig: vi.fn(() => ({
    dashboardOrigin: "https://fleetai.com",
    teamIds: ["team-1"],
  })),
}));

import {
  fetchFleetTaskFlagsForStatus,
  resolveFleetTaskFlag,
} from "@/lib/fleet-task-flags-api";
import { refreshSeniorReviewFlagsFromFleet } from "@/lib/senior-review-flags";
import {
  OFFBOARDING_THREAD_EXISTS_FLAG_NOTE,
  confirmPendingSeniorReviewFlagsForOffboardingThreadUsers,
} from "@/lib/senior-review-flags-confirm-offboarding-threads";

function rawPendingFlag(input: {
  id: string;
  creatorId?: string;
  creatorEmail?: string;
}) {
  return {
    id: input.id,
    task_id: "task-1",
    reason: "ai_generated",
    created_at: "2026-01-01T00:00:00.000Z",
    flagger: { id: "qa-1", full_name: "QA", email: "qa@example.com" },
    task: {
      id: "task-1",
      key: "task-key-1",
      task_lifecycle_status: "in_review",
      creator: {
        id: input.creatorId,
        full_name: "Writer",
        email: input.creatorEmail ?? "writer@example.com",
      },
      task_project_target: { project: { name: "Demo project", project_key: "demo" } },
      eval_task_versions: [{ env_key: "env", prompt: "prompt" }],
    },
  };
}

describe("confirmPendingSeniorReviewFlagsForOffboardingThreadUsers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("confirms pending flags for users with threads", async () => {
    vi.mocked(fetchFleetTaskFlagsForStatus).mockResolvedValue({
      flags: [
        rawPendingFlag({ id: "flag-1", creatorId: "user-1" }),
        rawPendingFlag({ id: "flag-2", creatorId: "user-2" }),
      ],
      totalCount: 2,
    });
    vi.mocked(resolveFleetTaskFlag).mockResolvedValue(undefined);
    vi.mocked(refreshSeniorReviewFlagsFromFleet).mockResolvedValue({
      snapshot: {
        fetchedAtIso: "2026-01-01T00:00:00.000Z",
        source: "fleet-api",
        teamIds: ["team-1"],
        pending: { flags: [], totalCount: 0 },
        confirmed: { flags: [], totalCount: 0 },
        dismissed: { flags: [], totalCount: 0 },
      },
      savedPath: "/tmp/snapshot.json",
    });

    const result = await confirmPendingSeniorReviewFlagsForOffboardingThreadUsers({
      cookie: "session=abc",
      usersWithThreads: [{ userId: "user-1", email: null }],
    });

    expect(result).toEqual({
      confirmedCount: 1,
      skippedNoPendingCount: 0,
      failed: [],
      refreshedSnapshot: true,
      error: null,
    });
    expect(resolveFleetTaskFlag).toHaveBeenCalledWith({
      cookie: "session=abc",
      dashboardOrigin: "https://fleetai.com",
      flagId: "flag-1",
      resolution: "confirmed",
      note: OFFBOARDING_THREAD_EXISTS_FLAG_NOTE,
    });
    expect(refreshSeniorReviewFlagsFromFleet).toHaveBeenCalledWith({
      cookie: "session=abc",
    });
  });

  it("matches pending flags by email when user id is missing", async () => {
    vi.mocked(fetchFleetTaskFlagsForStatus).mockResolvedValue({
      flags: [rawPendingFlag({ id: "flag-1", creatorEmail: "writer@example.com" })],
      totalCount: 1,
    });
    vi.mocked(resolveFleetTaskFlag).mockResolvedValue(undefined);
    vi.mocked(refreshSeniorReviewFlagsFromFleet).mockResolvedValue({
      snapshot: {
        fetchedAtIso: "2026-01-01T00:00:00.000Z",
        source: "fleet-api",
        teamIds: ["team-1"],
        pending: { flags: [], totalCount: 0 },
        confirmed: { flags: [], totalCount: 0 },
        dismissed: { flags: [], totalCount: 0 },
      },
      savedPath: "/tmp/snapshot.json",
    });

    const result = await confirmPendingSeniorReviewFlagsForOffboardingThreadUsers({
      cookie: "session=abc",
      usersWithThreads: [{ userId: null, email: "writer@example.com" }],
    });

    expect(result.confirmedCount).toBe(1);
    expect(resolveFleetTaskFlag).toHaveBeenCalledOnce();
  });

  it("counts users with threads but no pending flags as skipped", async () => {
    vi.mocked(fetchFleetTaskFlagsForStatus).mockResolvedValue({
      flags: [],
      totalCount: 0,
    });

    const result = await confirmPendingSeniorReviewFlagsForOffboardingThreadUsers({
      cookie: "session=abc",
      usersWithThreads: [{ userId: "user-1", email: "writer@example.com" }],
    });

    expect(result).toEqual({
      confirmedCount: 0,
      skippedNoPendingCount: 1,
      failed: [],
      refreshedSnapshot: false,
      error: null,
    });
    expect(resolveFleetTaskFlag).not.toHaveBeenCalled();
  });
});
