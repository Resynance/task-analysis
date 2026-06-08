import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildOffboardingCombinedReportsHtml,
  extractReportDocumentParts,
  offboardingReportEntryLabel,
  stripReportProviderMeta,
} from "@/lib/offboarding-review-reports-combined-pdf";
import { collectCachedAnalysisReportEntries } from "@/lib/offboarding-review-reports-collect";
import { buildOffboardingAuthenticityReportHtml } from "@/lib/offboarding-review-authenticity-pdf-render";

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

vi.mock("@/lib/offboarding-review-authenticity-pdf-export", () => ({
  resolveOffboardingAuthenticityPdfReportForExport: vi.fn(),
  resolveOffboardingPangramWriterAuthenticityPdfReportForExport: vi.fn(),
}));

import { loadOffboardingUserTasksPdfInput } from "@/lib/offboarding-user-tasks-pdf-data";
import {
  resolveOffboardingAuthenticityPdfReportForExport,
  resolveOffboardingPangramWriterAuthenticityPdfReportForExport,
} from "@/lib/offboarding-review-authenticity-pdf-export";
import { fetchOffboardingUserRecentTasks } from "@/lib/offboarding-review-recent-tasks";
import { loadOffboardingRecentTasksFeedbackAnalysis } from "@/lib/offboarding-recent-tasks-feedback-analysis-store";
import { collectOffboardingReportEntries } from "@/lib/offboarding-review-reports-collect";
import { OFFBOARDING_COMBINED_REPORT_MAX_TASKS } from "@/lib/offboarding-review-shared";

function makeTaskRow(index: number) {
  return {
    taskKey: `TASK-${index}`,
    project: "Finance",
    prompt: `Prompt ${index}`,
    environment: "harbor",
    lifecycleStage: "production",
    hasQaFeedback: true,
    createdAtIso: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
  };
}

describe("offboarding combined reports", () => {
  beforeEach(() => {
    vi.mocked(resolveOffboardingAuthenticityPdfReportForExport).mockResolvedValue(null);
    vi.mocked(resolveOffboardingPangramWriterAuthenticityPdfReportForExport).mockResolvedValue(
      null,
    );
  });

  it("extracts body content and strips per-report print hints", () => {
    const html = `<!DOCTYPE html><html><head><style>body { margin: 0; }</style></head><body>
      <h1>Report</h1>
      <p class="hint">Save as PDF</p>
    </body></html>`;

    const parts = extractReportDocumentParts(html);
    expect(parts.styles).toEqual(["body { margin: 0; }"]);
    expect(parts.body).toContain("<h1>Report</h1>");
    expect(parts.body).not.toContain("hint");
  });

  it("strips provider and model metadata from embedded report sections", () => {
    const legacyHtml = `<!DOCTYPE html><html><body>
      <p class="meta">Generated: Jan 1, 2026 · Provider: OpenRouter (openai/gpt-4o-mini)<br />Scope: 40 tasks</p>
    </body></html>`;

    const parts = extractReportDocumentParts(legacyHtml);
    expect(parts.body).toContain("Generated: Jan 1, 2026");
    expect(parts.body).toContain("Scope: 40 tasks");
    expect(parts.body).not.toContain("Provider:");
    expect(parts.body).not.toContain("OpenRouter");
    expect(parts.body).not.toContain("openai/gpt-4o-mini");
  });

  it("omits provider and model from authenticity section in combined PDF", () => {
    const authenticityHtml = buildOffboardingAuthenticityReportHtml({
      generatedAtIso: "2026-01-01T00:00:00.000Z",
      provider: "openrouter",
      llmModel: "openai/gpt-4o-mini",
      summary: {
        total: 0,
        highProbabilityScore: 70,
        aiGeneratedHighProbabilityCount: 0,
        overallRisk: "low",
        rationale: "No tasks.",
      },
      tasks: [],
    });

    const combinedHtml = buildOffboardingCombinedReportsHtml({
      generatedAtIso: "2026-05-31T12:00:00.000Z",
      userId: "user-1",
      email: "alex@example.com",
      displayName: "Alex Example",
      sections: [
        {
          filename: "authenticity-report.html",
          label: offboardingReportEntryLabel("authenticity-report.html"),
          html: authenticityHtml,
        },
      ],
    });

    expect(combinedHtml).toContain("Authenticity report");
    expect(combinedHtml).toContain("Offboarding authenticity report");
    expect(combinedHtml).not.toContain("Provider:");
    expect(combinedHtml).not.toContain("OpenRouter");
    expect(combinedHtml).not.toContain("openai/gpt-4o-mini");
  });

  it("stripReportProviderMeta removes inline and br-prefixed provider lines", () => {
    const stripped = stripReportProviderMeta(
      'Generated: Jan 1 · Provider: Pangram AI detection (v3) + OpenRouter (gpt-4o-mini)<br />Scope: 40',
    );
    expect(stripped).toBe("Generated: Jan 1<br />Scope: 40");
  });

  it("builds one combined printable document with a cover page and sections", () => {
    const html = buildOffboardingCombinedReportsHtml({
      generatedAtIso: "2026-05-31T12:00:00.000Z",
      userId: "user-1",
      email: "alex@example.com",
      displayName: "Alex Example",
      sections: [
        {
          filename: "similarity-report.html",
          label: offboardingReportEntryLabel("similarity-report.html"),
          html: `<!DOCTYPE html><html><head><style>.pair { color: red; }</style></head><body><h1>Similarity</h1></body></html>`,
        },
        {
          filename: "tasks.html",
          label: offboardingReportEntryLabel("tasks.html"),
          html: `<!DOCTYPE html><html><head></head><body><h1>Tasks</h1></body></html>`,
        },
      ],
    });

    expect(html).toContain("Offboarding review — combined reports");
    expect(html).toContain("Included reports");
    expect(html).toContain("Similarity analysis");
    expect(html).toContain("Tasks export");
    expect(html).toContain('class="combined-report-section"');
    expect(html).toContain("<h1>Similarity</h1>");
    expect(html).toContain("<h1>Tasks</h1>");
    expect(html).toContain("Save as PDF");
  });

  it("includes flag reason and flagged tasks on the cover page", () => {
    const html = buildOffboardingCombinedReportsHtml({
      generatedAtIso: "2026-05-31T12:00:00.000Z",
      userId: "user-1",
      email: "alex@example.com",
      displayName: "Alex Example",
      flagReason: "AI generated",
      flaggedTaskIds: ["TASK-foo", "TASK-bar"],
      sections: [
        {
          filename: "similarity-report.html",
          label: offboardingReportEntryLabel("similarity-report.html"),
          html: `<!DOCTYPE html><html><body><h1>Similarity</h1></body></html>`,
        },
      ],
    });

    expect(html).toContain("Flag reason");
    expect(html).toContain("AI generated");
    expect(html).toContain("Included flagged tasks (2)");
    expect(html).toContain("TASK-foo");
    expect(html).toContain("TASK-bar");
  });

  it("returns an empty list when no cached analysis reports exist", async () => {
    const entries = await collectCachedAnalysisReportEntries({} as never, {
      userId: "00000000-0000-0000-0000-000000000000",
      email: "missing-user@example.com",
      displayName: "Missing User",
    });

    expect(entries).toEqual([]);
  });

  it("includes Pangram writer authenticity when cached", async () => {
    vi.mocked(resolveOffboardingPangramWriterAuthenticityPdfReportForExport).mockResolvedValue({
      generatedAtIso: "2026-01-01T00:00:00.000Z",
      provider: "pangram",
      reportVariant: "pangram_writer",
      pangramWriterMeta: { usedProductionOnly: true, maxTasks: 10 },
      summary: {
        total: 1,
        highProbabilityScore: 70,
        aiGeneratedHighProbabilityCount: 0,
        overallRisk: "low",
        rationale: "All tasks scored below threshold.",
      },
      tasks: [],
    });

    const entries = await collectCachedAnalysisReportEntries({} as never, {
      userId: "user-1",
      email: "alex@example.com",
      displayName: "Alex Example",
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]?.kind).toBe("pangram_writer_authenticity");
    expect(entries[0]?.filename).toBe("pangram-writer-authenticity-report.html");
    expect(entries[0]?.html).toContain("Offboarding Pangram authenticity report (task writers)");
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

    const feedbackFollowThrough = entries.find(
      (entry) => entry.kind === "feedback_follow_through",
    );
    expect(feedbackFollowThrough?.filename).toBe("feedback-follow-through-report.html");
    expect(feedbackFollowThrough?.html).toContain("Revision feedback follow-through");
    expect(feedbackFollowThrough?.html).toContain(
      "Expert generally addressed revision feedback.",
    );

    const recentTasks = entries.find((entry) => entry.kind === "recent_tasks");
    expect(recentTasks?.filename).toBe("recent-tasks.html");
    expect(recentTasks?.html).toContain("TASK-1");
    expect(recentTasks?.html).not.toContain("Feedback follow-through analysis");
  });

  it("places full tasks last and limits to the most recent 40", async () => {
    const sortedTasks = Array.from({ length: 55 }, (_, index) => makeTaskRow(54 - index));
    vi.mocked(loadOffboardingUserTasksPdfInput).mockResolvedValueOnce({
      generatedAtIso: "2026-05-31T12:00:00.000Z",
      user: {
        userId: "user-1",
        displayName: "Alex Example",
        email: "alex@example.com",
      },
      tasks: sortedTasks,
    });

    vi.mocked(fetchOffboardingUserRecentTasks).mockResolvedValueOnce({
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
          key: "TASK-RECENT",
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
    vi.mocked(loadOffboardingRecentTasksFeedbackAnalysis).mockReturnValue(null);

    const entries = await collectOffboardingReportEntries({} as never, {
      userId: "user-1",
      email: "alex@example.com",
      displayName: "Alex Example",
      cookie: "fleet-session=abc",
    });

    expect(entries.at(-1)?.kind).toBe("tasks");
    expect(entries.at(-2)?.kind).toBe("recent_tasks");
    expect(entries.at(-1)?.html).toContain(
      `Showing ${OFFBOARDING_COMBINED_REPORT_MAX_TASKS} most recent of 55 tasks`,
    );
    expect(entries.at(-1)?.html).toContain("TASK-54");
    expect(entries.at(-1)?.html).not.toContain("TASK-14");
  });
});
