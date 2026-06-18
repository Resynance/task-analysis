import { describe, expect, it } from "vitest";
import { buildOffboardingRecentTasksReportHtml } from "@/lib/offboarding-recent-tasks-pdf";
import type { OffboardingRecentTasksPdfInput } from "@/lib/offboarding-recent-tasks-pdf";

describe("offboarding recent tasks pdf", () => {
  it("renders versions and feedback in timeline order", () => {
    const input: OffboardingRecentTasksPdfInput = {
      generatedAtIso: "2026-05-26T12:00:00.000Z",
      user: {
        userId: "user-1",
        displayName: "Ada Lovelace",
        email: "ada@example.com",
      },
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
          currentVersionNo: 2,
          versionCount: 2,
          feedbackCount: 1,
          timeline: [
            {
              kind: "version",
              versionId: "v1",
              versionNo: 1,
              createdAt: "2026-05-20T12:00:00.000Z",
              envKey: "harbor",
              prompt: "First prompt",
              metadata: null,
            },
            {
              kind: "feedback",
              id: 42,
              createdAt: "2026-05-21T12:00:00.000Z",
              feedbackContent: "Clarify step 3",
              isPositive: false,
              isAdmin: false,
              isSystem: false,
              createdBy: "qa-1",
              rejectionReasonLabel: "Prompt is unclear",
              promptQualityRating: null,
              attemptedActions: null,
              taskFeedbackDetail: null,
              generalFeedback: null,
            },
            {
              kind: "version",
              versionId: "v2",
              versionNo: 2,
              createdAt: "2026-05-22T12:00:00.000Z",
              envKey: "harbor",
              prompt: "Revised prompt",
              metadata: null,
              resubmissionNotes: "Added the output format QA requested.",
            },
          ],
        },
      ],
    };

    const html = buildOffboardingRecentTasksReportHtml(input);
    expect(html).toContain("Recent production tasks");
    expect(html).toContain("First prompt");
    expect(html).toContain("Clarify step 3");
    expect(html).toContain("Revised prompt");
    expect(html).toContain("Writer notes");
    expect(html).toContain("Added the output format QA requested.");
    expect(html).toContain("QA feedback");
    expect(html).toContain("production");
  });

  it("includes feedback follow-through analysis when provided", () => {
    const input: OffboardingRecentTasksPdfInput = {
      generatedAtIso: "2026-05-26T12:00:00.000Z",
      user: {
        userId: "user-1",
        displayName: "Ada Lovelace",
        email: "ada@example.com",
      },
      tasks: [],
      feedbackAnalysis: {
        generatedAtIso: "2026-05-26T13:00:00.000Z",
        model: "gpt-4o-mini",
        provider: "openrouter",
        taskCount: 1,
        revisionFeedbackCount: 1,
        analysis: {
          overallSummary: "Most revision feedback was addressed in later versions.",
          tasks: [
            {
              taskKey: "TASK-1",
              taskSummary: "Clarification request was incorporated.",
              items: [
                {
                  feedbackId: 42,
                  verdict: "addressed",
                  rationale: "Version 2 added the requested output format.",
                },
              ],
            },
          ],
          patterns: ["Prompt clarity feedback was usually addressed."],
        },
      },
    };

    const html = buildOffboardingRecentTasksReportHtml(input);
    expect(html).toContain("Feedback follow-through analysis");
    expect(html).toContain("Most revision feedback was addressed in later versions.");
    expect(html).toContain("Addressed");
    expect(html).toContain("Prompt clarity feedback was usually addressed.");
  });
});
