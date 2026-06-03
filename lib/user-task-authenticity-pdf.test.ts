import { describe, expect, it } from "vitest";
import {
  buildUserTaskAuthenticityReportHtml,
  sortAuthenticityTasksNewestFirst,
} from "@/lib/user-task-authenticity-pdf";
import type { UserTaskAuthenticityTaskResult } from "@/lib/user-task-authenticity-types";

function task(
  id: string,
  sourceIndex: number,
  createdAtIso: string | null,
  aiScore?: number,
): UserTaskAuthenticityTaskResult {
  return {
    id,
    sourceIndex,
    title: null,
    createdBy: "user-1",
    project: "Finance (finance)",
    environment: "harbor",
    createdAtIso,
    aht: null,
    text: `Prompt for ${id}`,
    textPreview: `Prompt for ${id}`,
    deterministicScore: 10,
    risk: "low",
    signals: [],
    nearestNeighbor: null,
    templateGroupSize: 1,
    llm:
      aiScore == null
        ? null
        : {
            risk: aiScore >= 70 ? "high" : aiScore >= 40 ? "medium" : "low",
            ai_generated: aiScore,
            templated: 0,
            similar: 0,
            translated: 0,
            aht_feasibility: "unknown",
            aht_rationale: "",
            rationale: "Test rationale",
            ai_generated_rationale: "",
            ai_generated_evidence: [],
            evidence: [],
          },
    llmReviews: [],
  };
}

describe("user task authenticity pdf", () => {
  it("renders project, environment, created date, and newest-first order", () => {
    const tasks = sortAuthenticityTasksNewestFirst([
      task("older-task", 1, "2026-01-01T00:00:00.000Z", 25),
      task("newer-task", 0, "2026-03-01T00:00:00.000Z", 85),
    ]);

    const html = buildUserTaskAuthenticityReportHtml({
      generatedAtIso: "2026-05-26T12:00:00.000Z",
      summary: {
        total: 2,
        highProbabilityScore: 70,
        aiGeneratedHighProbabilityCount: 1,
        llmSummary: null,
      },
      tasks,
    });

    expect(html).toContain("Rating summary");
    expect(html).toContain("2 tasks reviewed");
    expect(html).toContain('class="rating-count">1</span>');
    expect(html).not.toContain("Overall AI-generation risk:");
    expect(html).toContain("Finance (finance)");
    expect(html).toContain("harbor");
    expect(html.indexOf("newer-task")).toBeLessThan(html.indexOf("older-task"));
  });
});
