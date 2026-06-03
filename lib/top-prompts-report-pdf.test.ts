import { describe, expect, it } from "vitest";

import { buildTopPromptsReportPdfHtml } from "@/lib/top-prompts-report-pdf";
import type { TopPromptsReport } from "@/lib/top-prompts-report-types";

function minimalReport(overrides: Partial<TopPromptsReport> = {}): TopPromptsReport {
  return {
    projectFilter: "finance_long_horizon",
    envFilter: "quickbooks",
    projectLabel: "finance_long_horizon",
    envLabel: "Quickbooks",
    entries: [
      {
        rank: 1,
        promptId: "p1",
        taskKey: "task_abc",
        writerLabel: "Ada Writer · ada@example.com",
        writerProfileHref: null,
        reviewerLabel: "QA Reviewer",
        aiScore: "EXCELLENT" as const,
        aiRationale: "Clear success criteria and verifiable steps.",
        analyzedAt: "2026-05-10T12:00:00.000Z",
        qaRating: "top_10",
        promptBody: "Do the reconciliation task.",
        guidelineName: "Finance LH rubric",
        feedbackBody: "Great task structure.",
        passAtKScore: 0.35,
      },
    ],
    diagnostics: {
      productionInScopeCount: 20,
      productionExcellentCount: 10,
      top10FeedbackInScopeCount: 5,
      eligibleCount: 3,
      eligiblePassAtKAndExcellentCount: 1,
      matchedWithPassAtKCount: 2,
    },
    ...overrides,
  };
}

describe("buildTopPromptsReportPdfHtml", () => {
  it("includes scope, entry details, and print script", () => {
    const html = buildTopPromptsReportPdfHtml({
      report: minimalReport(),
      generatedAtIso: "2026-05-16T12:00:00.000Z",
    });
    expect(html).toContain("Top prompts report");
    expect(html).toContain("finance_long_horizon");
    expect(html).toContain("Quickbooks");
    expect(html).toContain("task_abc");
    expect(html).toContain("Great task structure");
    expect(html).toContain("window.print");
    expect(html).not.toContain("AI rubric");
    expect(html).not.toContain("Dataset (imported tasks)");
    expect(html).toContain("Why this prompt scores well");
    expect(html).toContain("Clear success criteria");
    expect(html).toContain("Pass@k");
    expect(html).toContain("35%");
    expect(html).toContain("lower is better");
  });

  it("escapes HTML in prompt body", () => {
    const html = buildTopPromptsReportPdfHtml({
      report: minimalReport({
        entries: [
          {
            ...minimalReport().entries[0]!,
            promptBody: "<script>alert(1)</script>",
          },
        ],
      }),
    });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
