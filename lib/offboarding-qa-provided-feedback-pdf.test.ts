import { describe, expect, it } from "vitest";
import { buildOffboardingQaProvidedFeedbackReportHtml } from "@/lib/offboarding-qa-provided-feedback-pdf";
import type { OffboardingQaProvidedFeedbackPdfInput } from "@/lib/offboarding-qa-provided-feedback-pdf";

describe("offboarding qa provided feedback pdf", () => {
  it("renders feedback rows with scenario user story", () => {
    const input: OffboardingQaProvidedFeedbackPdfInput = {
      generatedAtIso: "2026-06-01T12:00:00.000Z",
      fetchedAtIso: "2026-06-01T11:00:00.000Z",
      user: {
        userId: "user-1",
        displayName: "Alex Reviewer",
        email: "alex@example.com",
      },
      summary: {
        feedbackCount: 1,
        approvedCount: 0,
        rejectedCount: 1,
        ingestedCount: 1,
        missingCount: 0,
      },
      feedback: [
        {
          id: 42,
          createdAtIso: "2026-05-27T15:43:28.135168+00:00",
          feedbackContent: "Please tighten the acceptance criteria.",
          isPositive: false,
          promptQualityRating: "average",
          rejectionReasonLabel: "Scope unclear",
          evalTaskId: "task-1",
          taskKey: "TASK-100",
          taskLifecycleStatus: "production",
          projectLabel: "Finance LH (finance-lh)",
          taskScenarioId: 18973,
          scenarioTitle: "Impact vs Effort",
          userStory: "As a PM, I want to prioritize work.",
          taskPrompt: "Create a dashboard for sprint planning.",
          hasLaterFeedbackFromOthers: true,
          ingestStatus: "ingested",
        },
      ],
    };

    const html = buildOffboardingQaProvidedFeedbackReportHtml(input);
    expect(html).toContain("QA feedback");
    expect(html).toContain("Alex Reviewer");
    expect(html).toContain("Please tighten the acceptance criteria.");
    expect(html).toContain("Impact vs Effort");
    expect(html).toContain("As a PM, I want to prioritize work.");
    expect(html).toContain("Create a dashboard for sprint planning.");
    expect(html).toContain("Later feedback from others");
    expect(html).toContain("Yes");
    expect(html).toContain("Revision requested");
  });
});
