import { describe, expect, it, vi } from "vitest";
import { collectCachedAnalysisReportEntries } from "@/lib/offboarding-review-reports-zip";

vi.mock("@/lib/offboarding-review-recent-tasks", () => ({
  fetchOffboardingUserRecentTasks: vi.fn(),
}));

vi.mock("@/lib/offboarding-recent-tasks-feedback-analysis-store", () => ({
  loadOffboardingRecentTasksFeedbackAnalysis: vi.fn(),
}));

vi.mock("@/lib/offboarding-user-tasks-pdf-data", () => ({
  loadOffboardingUserTasksPdfInput: vi.fn().mockResolvedValue({
    generatedAtIso: "2026-05-31T12:00:00.000Z",
    user: {
      userId: "user-1",
      displayName: "Alex Example",
      email: "alex@example.com",
    },
    tasks: [],
  }),
}));

import { fetchOffboardingUserRecentTasks } from "@/lib/offboarding-review-recent-tasks";
import { loadOffboardingRecentTasksFeedbackAnalysis } from "@/lib/offboarding-recent-tasks-feedback-analysis-store";
import { collectOffboardingReportEntries } from "@/lib/offboarding-review-reports-zip";

describe("offboarding reports zip", () => {
  it("returns an empty list when no cached analysis reports exist", () => {
    const entries = collectCachedAnalysisReportEntries({
      userId: "00000000-0000-0000-0000-000000000000",
      email: "missing-user@example.com",
      displayName: "Missing User",
    });

    expect(entries).toEqual([]);
  });

  it("includes recent-tasks.html when a Fleet cookie is provided", async () => {
    vi.mocked(loadOffboardingRecentTasksFeedbackAnalysis).mockReturnValue({
      generatedAtIso: "2026-05-31T13:00:00.000Z",
      model: "gpt-4o-mini",
      provider: "openrouter",
      taskCount: 1,
      revisionFeedbackCount: 1,
      analysis: {
        overallSummary: "Expert generally addressed revision feedback.",
        tasks: [
          {
            taskKey: "TASK-1",
            taskSummary: "Feedback was incorporated in v2.",
            items: [
              {
                feedbackId: 42,
                verdict: "addressed",
                rationale: "Version 2 clarified step 3 as requested.",
              },
            ],
          },
        ],
      },
    });

    vi.mocked(fetchOffboardingUserRecentTasks).mockResolvedValue({
      userId: "user-1",
      displayName: "Alex Example",
      email: "alex@example.com",
      fetchedAtIso: "2026-05-31T12:00:00.000Z",
      teamId: "team-1",
      taskCount: 1,
      fleetExpertUrl: "https://example.com/expert/user-1",
      tasks: [
        {
          id: "task-1",
          key: "TASK-1",
          taskLifecycleStatus: "production",
          taskModality: "computer_use",
          createdAt: "2026-05-20T12:00:00.000Z",
          envKey: "harbor",
          projectName: "Finance",
          projectKey: "finance",
          currentVersionNo: 1,
          versionCount: 1,
          feedbackCount: 0,
          timeline: [],
        },
      ],
    });

    const entries = await collectOffboardingReportEntries({} as never, {
      userId: "user-1",
      email: "alex@example.com",
      displayName: "Alex Example",
      cookie: "fleet-session=abc",
    });

    const recentTasks = entries.find((entry) => entry.kind === "recent_tasks");
    expect(recentTasks?.filename).toBe("recent-tasks.html");
    expect(recentTasks?.html).toContain("TASK-1");
    expect(recentTasks?.html).toContain("Feedback follow-through analysis");
    expect(recentTasks?.html).toContain("Expert generally addressed revision feedback.");
  });
});
