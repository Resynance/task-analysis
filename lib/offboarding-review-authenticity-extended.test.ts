import { describe, expect, it } from "vitest";
import { buildOffboardingAuthenticityReportHtml } from "@/lib/offboarding-review-authenticity-pdf-render";
import type { OffboardingAuthenticityPdfInput } from "@/lib/offboarding-review-authenticity-pdf-render";

describe("offboarding extended authenticity pdf", () => {
  it("labels extended reports with QA-reviewed scope", () => {
    const input: OffboardingAuthenticityPdfInput = {
      generatedAtIso: "2026-05-31T12:00:00.000Z",
      provider: "openrouter",
      reportVariant: "extended",
      llmModel: "openai/gpt-4o-mini",
      summary: {
        total: 1,
        highProbabilityScore: 70,
        aiGeneratedHighProbabilityCount: 0,
        overallRisk: "low",
        rationale: "All clear.",
      },
      tasks: [
        {
          id: "TASK-1",
          sourceIndex: 0,
          title: null,
          createdBy: "user-1",
          project: "Harbor",
          environment: "harbor",
          createdAtIso: "2026-05-01T00:00:00.000Z",
          lifecycleStatus: "staging",
          aht: null,
          text: "Sample prompt",
          textPreview: "Sample prompt",
          deterministicScore: 10,
          risk: "low",
          signals: [],
          nearestNeighbor: null,
          templateGroupSize: 0,
          llm: null,
          llmReviews: [],
        },
      ],
    };

    const html = buildOffboardingAuthenticityReportHtml(input);
    expect(html).toContain("Offboarding authenticity report");
    expect(html).toContain("QA-reviewed tasks (any lifecycle)");
    expect(html).toContain("<th>Lifecycle</th>");
    expect(html).toContain("Staging");
  });
});
