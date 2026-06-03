import { describe, expect, it, vi } from "vitest";
import { computePodMenteeMetrics } from "@/lib/mentorship-metrics";

describe("computePodMenteeMetrics", () => {
  it("counts tasks and feedback the mentee created as reviewer", async () => {
    const since = new Date("2026-05-01T00:00:00.000Z");

    const prisma = {
      feedback: {
        findMany: async () => [
          {
            id: "f1",
            extra: { is_positive: false },
            taskKey: "task-a",
            taskId: null,
            createdById: null,
            createdByName: null,
            createdByEmail: "ada@example.com",
            createdAt: new Date("2026-05-10T00:00:00.000Z"),
            sourceCreated: null,
          },
          {
            id: "f2",
            extra: { is_positive: true },
            taskKey: "task-a",
            taskId: null,
            createdById: null,
            createdByName: null,
            createdByEmail: "ada@example.com",
            createdAt: new Date("2026-05-11T00:00:00.000Z"),
            sourceCreated: null,
          },
          {
            id: "f3",
            extra: {},
            taskKey: "task-b",
            taskId: null,
            createdById: null,
            createdByName: null,
            createdByEmail: "ada@example.com",
            createdAt: new Date("2026-05-12T00:00:00.000Z"),
            sourceCreated: null,
          },
          {
            id: "f-other",
            extra: { is_positive: false },
            taskKey: "task-a",
            taskId: null,
            createdById: null,
            createdByName: null,
            createdByEmail: "other@example.com",
            createdAt: new Date("2026-05-13T00:00:00.000Z"),
            sourceCreated: null,
          },
        ],
      },
    };

    const promptMeta = [
      {
        id: "p1",
        projectKey: "proj",
        envKey: null,
        guidelineId: "g1",
        extra: {
          created_by: "user-1",
          created_by_email: "ada@example.com",
          task_lifecycle_status: "production",
        },
        createdAt: new Date("2026-05-09T00:00:00.000Z"),
        analyzedAt: null,
        score: null,
        rationale: null,
        sourceKey: "task-a",
        sourceId: null,
        taskModality: null,
        sourceCreated: null,
      },
      {
        id: "p2",
        projectKey: "proj",
        envKey: null,
        guidelineId: "g1",
        extra: {
          created_by: "user-1",
          created_by_email: "ada@example.com",
          task_lifecycle_status: "staging",
        },
        createdAt: new Date("2026-05-08T00:00:00.000Z"),
        analyzedAt: null,
        score: null,
        rationale: null,
        sourceKey: "task-b",
        sourceId: null,
        taskModality: null,
        sourceCreated: null,
      },
    ];

    const originalFetch = await import("@/lib/prompt-library-page");
    const fetchSpy = vi.spyOn(originalFetch, "fetchPromptLibraryMeta").mockResolvedValue(
      promptMeta as never,
    );

    const snapshot = await computePodMenteeMetrics(
      prisma as never,
      ["email:ada@example.com"],
      new Map(),
      { since },
    );

    fetchSpy.mockRestore();

    expect(snapshot.mentees).toHaveLength(1);
    expect(snapshot.mentees[0]?.promptCount).toBe(2);
    expect(snapshot.mentees[0]?.feedbackCount).toBe(3);
    expect(snapshot.mentees[0]?.qaFeedbackApproved).toBe(1);
    expect(snapshot.mentees[0]?.qaFeedbackRejected).toBe(1);
    expect(snapshot.mentees[0]?.qaFeedbackUnclassified).toBe(1);
    expect(snapshot.mentees[0]?.qaRejectionRatePercent).toBe(50);
    expect(snapshot.mentees[0]?.lifecycleCounts).toEqual([
      { key: "production", label: "Production", count: 1 },
      { key: "staging", label: "Staging", count: 1 },
    ]);
    expect(snapshot.totals.lifecycleCounts).toEqual([
      { key: "production", label: "Production", count: 1 },
      { key: "staging", label: "Staging", count: 1 },
    ]);
  });

  it("counts tasks when pod membership uses a spreadsheet stub id", async () => {
    const since = new Date("2026-05-01T00:00:00.000Z");
    const stubId = "e1c24ec2-b5cc-415f-ae7b-e2f8baf61a28";
    const realId = "9d0bda59-b142-4272-b325-a935ea9d3886";

    const prisma = {
      feedback: { findMany: async () => [] },
    };

    const promptMeta = [
      {
        id: "p1",
        projectKey: "proj",
        envKey: null,
        guidelineId: "g1",
        extra: {
          created_by: realId,
          created_by_email: "tommyad2025@gmail.com",
          task_lifecycle_status: "production",
        },
        createdAt: new Date("2026-05-26T00:00:00.000Z"),
        analyzedAt: null,
        score: null,
        rationale: null,
        sourceKey: "task-a",
        sourceId: null,
        taskModality: null,
        sourceCreated: null,
      },
    ];

    const originalFetch = await import("@/lib/prompt-library-page");
    const fetchSpy = vi.spyOn(originalFetch, "fetchPromptLibraryMeta").mockResolvedValue(
      promptMeta as never,
    );

    const joinExport = await import("@/lib/users-with-join-dates-export");
    const joinSpy = vi.spyOn(joinExport, "loadUsersWithJoinDatesExport").mockReturnValue({
      fileRelativePath: "users/users_with_join_dates.json",
      fileAbsolutePath: "/tmp/users_with_join_dates.json",
      fileExists: true,
      sourceTotal: 1,
      members: [
        {
          id: stubId,
          email: "tommyad2025@gmail.com",
          displayName: "Motunrola Adesakin",
          dateJoinedLabel: "May 26, 2026",
          dateJoinedIso: "2026-05-26T12:00:00.000Z",
        },
      ],
    });

    const usersLookup = await import("@/lib/users-lookup");
    const profileSpy = vi.spyOn(usersLookup, "loadUserLookupProfiles").mockReturnValue([
      {
        id: realId,
        fullName: "Motunrola Adesakin",
        email: "tommyad2025@gmail.com",
      },
    ]);

    const snapshot = await computePodMenteeMetrics(
      prisma as never,
      [`id:${stubId}`],
      new Map([[realId, "Motunrola Adesakin"]]),
      { since },
    );

    fetchSpy.mockRestore();
    joinSpy.mockRestore();
    profileSpy.mockRestore();

    expect(snapshot.mentees[0]?.promptCount).toBe(1);
  });

  it("omits QA rejection when a mentee has no feedback", async () => {
    const prisma = {
      feedback: { findMany: async () => [] },
    };

    const originalFetch = await import("@/lib/prompt-library-page");
    const fetchSpy = vi.spyOn(originalFetch, "fetchPromptLibraryMeta").mockResolvedValue([]);

    const snapshot = await computePodMenteeMetrics(
      prisma as never,
      ["email:nobody@example.com"],
      new Map(),
    );

    fetchSpy.mockRestore();

    expect(snapshot.mentees[0]?.feedbackCount).toBe(0);
    expect(snapshot.mentees[0]?.qaRejectionRatePercent).toBeNull();
  });
});
