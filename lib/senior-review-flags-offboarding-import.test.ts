import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/offboarding-review-added-users", () => ({
  appendOffboardingReviewAddedUser: vi.fn(),
}));

vi.mock("@/lib/offboarding-review", () => ({
  loadOffboardingReviewDashboard: vi.fn(),
}));

vi.mock("@/lib/users-lookup", () => ({
  loadUserLookupProfiles: vi.fn(() => []),
}));

vi.mock("@/lib/resolve-user-lookup-profile-from-fleet", () => ({
  FLEET_RESOLVED_OFFBOARDING_IMPORT_NOTE_SUFFIX:
    " Profile resolved from Fleet (not in users.json).",
  enrichUserLookupMapsFromFleet: vi.fn(async ({ profileById, profileByEmail }) => ({
    profileById,
    profileByEmail,
  })),
  resolveUserLookupProfileFromFleet: vi.fn(),
}));

import { appendOffboardingReviewAddedUser } from "@/lib/offboarding-review-added-users";
import { loadOffboardingReviewDashboard } from "@/lib/offboarding-review";
import { resolveUserLookupProfileFromFleet } from "@/lib/resolve-user-lookup-profile-from-fleet";
import { importSeniorReviewFlagPersonToOffboarding } from "@/lib/senior-review-flags-offboarding-import";
import type { SeniorReviewFlagsSnapshot } from "@/lib/senior-review-flags-types";

const prisma = {} as never;

function sampleSnapshot(): SeniorReviewFlagsSnapshot {
  return {
    fetchedAtIso: "2026-01-01T00:00:00.000Z",
    source: "test",
    teamIds: [],
    pending: {
      totalCount: 1,
      flags: [
        {
          id: "flag-1",
          taskId: "task-1",
          status: "pending",
          reason: "ai_generated",
          reasonLabel: "AI generated",
          note: "Reviewer suspects AI-generated content on TASK-ABC.",
          resolution: null,
          resolutionNote: null,
          createdAtIso: "2026-01-01T00:00:00.000Z",
          resolvedAtIso: null,
          flagger: {
            id: "qa-1",
            fullName: "QA Reviewer",
            email: "qa@example.com",
          },
          resolver: null,
          task: {
            id: "task-1",
            key: "TASK-ABC",
            lifecycleStatus: "in_review",
            projectName: "Demo",
            projectKey: "demo",
            envKey: "env-a",
            promptPreview: "Sample prompt",
            creator: {
              id: "fleet-user-1",
              fullName: "Fleet Writer",
              email: "writer@example.com",
            },
          },
        },
      ],
    },
    confirmed: { flags: [], totalCount: 0 },
    dismissed: { flags: [], totalCount: 0 },
  };
}

const emptySnapshot: SeniorReviewFlagsSnapshot = {
  fetchedAtIso: "2026-01-01T00:00:00.000Z",
  source: "test",
  teamIds: [],
  pending: { flags: [], totalCount: 0 },
  confirmed: { flags: [], totalCount: 0 },
  dismissed: { flags: [], totalCount: 0 },
};

describe("importSeniorReviewFlagPersonToOffboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loadOffboardingReviewDashboard).mockResolvedValue({
      users: [],
    } as never);
  });

  it("imports a user resolved from Fleet when missing from users.json", async () => {
    vi.mocked(resolveUserLookupProfileFromFleet).mockResolvedValue({
      id: "fleet-user-1",
      fullName: "Fleet Writer",
      email: "writer@example.com",
    });

    const result = await importSeniorReviewFlagPersonToOffboarding(prisma, {
      snapshot: sampleSnapshot(),
      roster: "task_writers",
      creatorId: "fleet-user-1",
      email: "writer@example.com",
      cookie: "session=abc",
      roleLabel: "task author",
    });

    expect(result.kind).toBe("imported");
    expect(resolveUserLookupProfileFromFleet).toHaveBeenCalledWith({
      cookie: "session=abc",
      userId: "fleet-user-1",
      email: "writer@example.com",
    });
    expect(appendOffboardingReviewAddedUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "fleet-user-1",
        displayName: "Fleet Writer",
        email: "writer@example.com",
        notes: expect.stringMatching(
          /Reason: AI generated[\s\S]*Flagged by: QA Reviewer[\s\S]*Reviewer note:[\s\S]*Reviewer suspects AI-generated content on TASK-ABC\./,
        ),
      }),
      "task_writers",
    );
    expect(appendOffboardingReviewAddedUser).toHaveBeenCalledWith(
      expect.objectContaining({
        notes: expect.stringContaining("Profile resolved from Fleet (not in users.json)."),
      }),
      "task_writers",
    );
  });

  it("still returns not_in_users_json when Fleet resolution fails", async () => {
    vi.mocked(resolveUserLookupProfileFromFleet).mockResolvedValue(null);

    const result = await importSeniorReviewFlagPersonToOffboarding(prisma, {
      snapshot: emptySnapshot,
      roster: "task_writers",
      creatorId: "missing-user",
      email: "missing@example.com",
      cookie: "session=abc",
    });

    expect(result.kind).toBe("not_in_users_json");
    expect(appendOffboardingReviewAddedUser).not.toHaveBeenCalled();
  });
});
