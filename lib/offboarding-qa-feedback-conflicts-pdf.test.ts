import { describe, expect, it } from "vitest";
import { buildOffboardingQaFeedbackConflictsReportHtml } from "@/lib/offboarding-qa-feedback-conflicts-pdf";
import type { OffboardingQaFeedbackConflictsPdfInput } from "@/lib/offboarding-qa-feedback-conflicts-pdf";

describe("offboarding qa feedback conflicts pdf", () => {
  it("renders analysis and case details", () => {
    const input: OffboardingQaFeedbackConflictsPdfInput = {
      generatedAtIso: "2026-06-01T12:00:00.000Z",
      fetchedAtIso: "2026-06-01T11:00:00.000Z",
      user: {
        userId: "qa-1",
        displayName: "Reviewer One",
        email: "qa@example.com",
      },
      cases: [
        {
          taskId: "task-1",
          taskKey: "TASK-1",
          taskLifecycleStatus: "production",
          projectName: "Finance",
          subjectFeedbackId: 10,
          subjectCreatedAt: "2026-05-20T12:00:00.000Z",
          subjectIsPositive: true,
          subjectFeedbackContent: "Looks good to me",
          subjectRejectionReasonLabel: null,
          subjectPromptQualityRating: null,
          hasLaterFeedback: true,
          laterFeedback: [
            {
              feedbackId: 11,
              createdAt: "2026-05-21T12:00:00.000Z",
              createdBy: "qa-2",
              reviewerDisplayName: "Reviewer Two",
              isPositive: false,
              isAdmin: false,
              isSystem: false,
              feedbackContent: "Missed safety requirements",
              rejectionReasonLabel: "quality",
              promptQualityRating: null,
            },
          ],
          timeline: [
            {
              kind: "version",
              versionId: "v1",
              versionNo: 1,
              createdAt: "2026-05-19T12:00:00.000Z",
              envKey: "harbor",
              prompt: "Do the task",
              metadata: null,
            },
          ],
        },
      ],
      analysis: {
        generatedAtIso: "2026-06-01T12:30:00.000Z",
        model: "gpt-4o-mini",
        provider: "openrouter",
        caseCount: 1,
        casesWithLaterFeedback: 1,
        analysis: {
          overallSummary: "Later feedback flagged issues the subject approval missed.",
          items: [
            {
              subjectFeedbackId: 10,
              taskKey: "TASK-1",
              issueKind: "likely_conflict",
              rationale: "Approval ignored verifier gaps raised later.",
            },
          ],
          patterns: ["Approvals before thorough verifier review."],
        },
      },
    };

    const html = buildOffboardingQaFeedbackConflictsReportHtml(input);
    expect(html).toContain("QA feedback potential conflicts");
    expect(html).toContain("Conflict analysis");
    expect(html).toContain("Later feedback flagged issues");
    expect(html).toContain("Likely conflict");
    expect(html).toContain("Looks good to me");
    expect(html).toContain("Missed safety requirements");
    expect(html).toContain("Reviewer Two");
    expect(html).toContain("Do the task");
  });
});
