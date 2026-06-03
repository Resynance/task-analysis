import { describe, expect, it } from "vitest";
import { summarizeOffboardingPangramAuthenticity } from "@/lib/offboarding-review-authenticity-summary";
import { buildOffboardingAuthenticityReportHtml } from "@/lib/offboarding-review-authenticity-pdf-render";
import type { OffboardingPangramAuthenticityTask } from "@/lib/offboarding-review-authenticity-types";

function makeTask(
  id: string,
  aiScorePercent: number,
): OffboardingPangramAuthenticityTask {
  return {
    id,
    sourceIndex: 0,
    title: null,
    createdBy: "user-1",
    project: "proj",
    environment: "prod",
    createdAtIso: "2026-01-01T00:00:00.000Z",
    aht: null,
    text: "Sample prompt text",
    textPreview: "Sample prompt text",
    deterministicScore: 0,
    risk: "low",
    signals: [],
    nearestNeighbor: null,
    templateGroupSize: 0,
    llm: null,
    llmReviews: [],
    pangram: {
      headline: "AI Detected",
      predictionShort: "Mixed",
      prediction: "Mixed content",
      fractionAi: aiScorePercent / 100,
      fractionAiAssisted: 0.1,
      fractionHuman: 0.2,
      windows: [],
      error: null,
      aiScorePercent,
      topWindows: [],
    },
  };
}

describe("offboarding Pangram authenticity", () => {
  it("summarizes high-risk counts from Pangram scores", () => {
    const summary = summarizeOffboardingPangramAuthenticity(
      [makeTask("a", 80), makeTask("b", 20)],
      70,
    );
    expect(summary.highRiskCount).toBe(1);
    expect(summary.maxAiScore).toBe(80);
    expect(summary.overallRisk).toBe("high");
  });

  it("renders full Pangram segment text without truncation", () => {
    const longSegment =
      "I'm doing a documentation tidy-up in Vault ahead of our architecture review, and I'd like you to handle the page wrangling across our spaces. Start in the Production space and consolidate duplicate runbooks before the review meeting.";
    const task = makeTask("task-1", 85);
    task.pangram.topWindows = [
      {
        text: longSegment,
        label: "AI-Generated",
        aiAssistanceScore: 0.99,
        confidence: "High",
      },
    ];

    const html = buildOffboardingAuthenticityReportHtml({
      generatedAtIso: "2026-01-01T00:00:00.000Z",
      provider: "pangram",
      summary: {
        total: 1,
        highProbabilityScore: 70,
        aiGeneratedHighProbabilityCount: 1,
        overallRisk: "high",
        rationale: "1 of 1 tasks scored high.",
      },
      tasks: [task],
    });

    expect(html).toContain("documentation tidy-up in Vault");
    expect(html).not.toContain("Produ…");
  });

  it("renders Pangram-specific report HTML", () => {
    const html = buildOffboardingAuthenticityReportHtml({
      generatedAtIso: "2026-01-01T00:00:00.000Z",
      provider: "pangram",
      summary: {
        total: 1,
        highProbabilityScore: 70,
        aiGeneratedHighProbabilityCount: 1,
        overallRisk: "high",
        rationale: "1 of 1 tasks scored high.",
      },
      tasks: [makeTask("task-1", 85)],
    });

    expect(html).toContain("Provider: Pangram AI detection (v3)");
    expect(html).toContain("Pangram headline");
    expect(html).not.toContain("Model Details");
  });
});
