import { describe, expect, it } from "vitest";
import {
  buildFeedbackFollowThroughAnalysisSectionHtml,
  buildOffboardingFeedbackFollowThroughReportHtml,
} from "@/lib/offboarding-feedback-follow-through-pdf";
import type { RecentTaskFeedbackAnalysisResponse } from "@/lib/offboarding-recent-tasks-feedback-analysis-types";

const analysis: RecentTaskFeedbackAnalysisResponse = {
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
};

describe("buildOffboardingFeedbackFollowThroughReportHtml", () => {
  it("builds a standalone printable report", () => {
    const html = buildOffboardingFeedbackFollowThroughReportHtml({
      generatedAtIso: "2026-05-31T12:00:00.000Z",
      user: {
        userId: "user-1",
        displayName: "Alex Example",
        email: "alex@example.com",
      },
      analysis,
      sourceContext: {
        savedAtIso: "2026-05-31T12:00:00.000Z",
        tasksByKey: {
          "TASK-1": {
            taskKey: "TASK-1",
            taskLifecycleStatus: "production",
            projectName: "Long-Horizon",
            projectKey: "long-horizon",
            envKey: "outlook",
            prompt: "Post a message in the Incidents channel and send an email.",
          },
        },
        items: [
          {
            feedbackId: 42,
            taskKey: "TASK-1",
            feedbackContent: "Please clarify step 3.",
            rejectionReasonLabel: "Prompt is unclear",
            promptQualityRating: null,
            attemptedActions: "Blocked on JQL error.",
            taskFeedbackDetail: null,
            generalFeedback: null,
            feedbackCreatedAtIso: "2026-05-01T12:00:00.000Z",
            revisionWriterNotes: "Fixed step 3 and the JQL filter.",
            revisionWriterNotesVersionNo: 2,
          },
        ],
      },
    });

    expect(html).toContain("Revision feedback follow-through");
    expect(html).toContain("Task 1");
    expect(html).toContain("Long-Horizon");
    expect(html).toContain("outlook");
    expect(html).toContain("production");
    expect(html).toContain("Post a message in the Incidents channel");
    expect(html).toContain("QA feedback provided");
    expect(html).toContain("Please clarify step 3.");
    expect(html).toContain("Blocked on JQL error.");
    expect(html).toContain("Writer's notes (version 2)");
    expect(html).toContain("Fixed step 3 and the JQL filter.");
    expect(html).toContain("Follow-through assessment");
  });
});

describe("buildFeedbackFollowThroughAnalysisSectionHtml", () => {
  it("renders verdict labels", () => {
    const html = buildFeedbackFollowThroughAnalysisSectionHtml(analysis);
    expect(html).toContain("Addressed");
    expect(html).toContain("Feedback #42");
  });
});
