import { describe, expect, it } from "vitest";
import { summarizeOffboardingAuthenticity } from "@/lib/offboarding-review-authenticity-summary";
import { buildOffboardingAuthenticityReportHtml } from "@/lib/offboarding-review-authenticity-pdf-render";
import type { OffboardingAuthenticityTask } from "@/lib/offboarding-review-authenticity-types";

function makeTask(id: string, llmAiScore: number): OffboardingAuthenticityTask {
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
    llm: {
      id,
      risk: llmAiScore >= 70 ? "high" : llmAiScore >= 40 ? "medium" : "low",
      ai_generated: llmAiScore,
      templated: 0,
      similar: 0,
      translated: 0,
      rationale: "LLM flagged generic phrasing.",
      evidence: ["Repeated template opener"],
      ai_generated_rationale: "Reads like AI boilerplate.",
      ai_generated_evidence: ["No domain-specific constraints"],
      aht_feasibility: "unknown",
      aht_rationale: "",
    },
    llmReviews: [],
  };
}

describe("offboarding authenticity (OpenRouter)", () => {
  it("summarizes high-risk counts from LLM scores", () => {
    const summary = summarizeOffboardingAuthenticity(
      [makeTask("a", 85), makeTask("b", 15)],
      70,
      { overall_risk: "high", rationale: "LLM summary." },
    );
    expect(summary.highRiskCount).toBe(1);
    expect(summary.maxAiScore).toBe(85);
    expect(summary.overallRisk).toBe("high");
  });

  it("renders OpenRouter LLM report HTML", () => {
    const html = buildOffboardingAuthenticityReportHtml({
      generatedAtIso: "2026-01-01T00:00:00.000Z",
      provider: "openrouter",
      llmModel: "openai/gpt-4o-mini",
      summary: {
        total: 1,
        highProbabilityScore: 70,
        aiGeneratedHighProbabilityCount: 1,
        overallRisk: "high",
        rationale: "1 of 1 tasks scored high.",
        llmSummary: {
          overall_risk: "high",
          rationale: "LLM flagged one task.",
          recommendations: [],
        },
      },
      tasks: [makeTask("task-1", 85)],
    });

    expect(html).not.toContain("OpenRouter");
    expect(html).not.toContain("openai/gpt-4o-mini");
    expect(html).toContain("LLM review");
    expect(html).not.toContain("Pangram headline");
  });

  it("still renders legacy Pangram sections when present on cached reports", () => {
    const task = makeTask("task-1", 72);
    task.pangram = {
      headline: "AI Detected",
      predictionShort: "Mixed",
      prediction: "Mixed content",
      fractionAi: 0.85,
      fractionAiAssisted: 0.1,
      fractionHuman: 0.05,
      windows: [],
      error: null,
      aiScorePercent: 85,
      topWindows: [],
    };

    const html = buildOffboardingAuthenticityReportHtml({
      generatedAtIso: "2026-01-01T00:00:00.000Z",
      provider: "pangram",
      summary: {
        total: 1,
        highProbabilityScore: 70,
        aiGeneratedHighProbabilityCount: 1,
        overallRisk: "high",
        rationale: "Legacy report.",
      },
      tasks: [task],
    });

    expect(html).toContain("Legacy Pangram analysis");
    expect(html).toContain("Pangram headline");
  });

  it("renders Pangram writer report HTML as primary Pangram analysis", () => {
    const task = makeTask("task-1", 0);
    task.llm = null;
    task.pangram = {
      headline: "AI Detected",
      predictionShort: "Mixed",
      prediction: "Mixed content",
      fractionAi: 0.85,
      fractionAiAssisted: 0.1,
      fractionHuman: 0.05,
      windows: [],
      error: null,
      aiScorePercent: 85,
      topWindows: [],
    };

    const html = buildOffboardingAuthenticityReportHtml({
      generatedAtIso: "2026-01-01T00:00:00.000Z",
      provider: "pangram",
      reportVariant: "pangram_writer",
      pangramWriterMeta: { usedProductionOnly: true, maxTasks: 10 },
      summary: {
        total: 1,
        highProbabilityScore: 70,
        aiGeneratedHighProbabilityCount: 1,
        overallRisk: "high",
        rationale: "1 of 1 tasks scored high.",
      },
      tasks: [task],
    });

    expect(html).toContain("Offboarding Pangram authenticity report (task writers)");
    expect(html).toContain("Pangram analysis");
    expect(html).toContain("production-lifecycle tasks");
    expect(html).not.toContain("Legacy Pangram analysis");
    expect(html).not.toContain("LLM review");
  });

  it("renders extended authenticity when LLM rationale is missing", () => {
    const html = buildOffboardingAuthenticityReportHtml({
      generatedAtIso: "2026-01-01T00:00:00.000Z",
      provider: "openrouter",
      reportVariant: "extended",
      summary: {
        total: 1,
        highProbabilityScore: 70,
        aiGeneratedHighProbabilityCount: 0,
        overallRisk: "low",
        rationale: "No tasks scored high.",
      },
      tasks: [
        {
          id: "TASK-1",
          text: "Prompt body",
          project: "Demo",
          environment: "harbor",
          createdAtIso: "2026-01-01T00:00:00.000Z",
          lifecycleStatus: "production",
          signals: [],
          llm: {
            ai_generated: 12,
            ai_generated_rationale: null,
            ai_generated_evidence: [],
            rationale: "",
            evidence: [],
          },
          pangram: null,
        },
      ],
    });

    expect(html).toContain("Offboarding authenticity report");
    expect(html).toContain("Prompt body");
  });
});
