import { describe, expect, it } from "vitest";
import { buildPromptSimilarityProjectReportHtml } from "@/lib/prompt-similarity-check-pdf";
import type { PromptSimilarityProjectReport } from "@/lib/prompt-similarity-check";
import {
  similarityCheckProjectReportHref,
  similarityCheckProjectReportPrintHref,
} from "@/lib/prompt-similarity-check-url";

function minimalReport(
  overrides: Partial<PromptSimilarityProjectReport> = {},
): PromptSimilarityProjectReport {
  return {
    projectFilter: "tryouts",
    projectLabel: "Tryouts",
    scope: "environment",
    scopeLabel: "Environment (all authors)",
    minJaccardPercent: 25,
    includeTryouts: true,
    generatedAtIso: "2026-05-15T12:00:00.000Z",
    libraryTotal: 100,
    sections: [
      {
        envFilter: "harbor",
        envLabel: "Harbor",
        result: {
          scope: "environment",
          projectFilter: "tryouts",
          envFilter: "harbor",
          minJaccardPercent: 25,
          scopeDiagnostics: {
            libraryTotal: 100,
            matchProjectCount: 50,
            matchProjectEnvCount: 20,
            matchProductionCount: 18,
            nonProductionExcludedCount: 2,
            tryoutsExcludedCount: 0,
            envCountsInProject: [],
          },
          promptCount: 18,
          comparablePromptCount: 18,
          emptyTextCount: 0,
          pairsCompared: 153,
          pairCount: 1,
          cappedPairs: false,
          skippedTryouts: false,
          maxOverlapPercent: 42.5,
          pairs: [
            {
              promptAId: "a1",
              promptBId: "b1",
              sourceKeyA: "task_a",
              sourceKeyB: "task_b",
              authorKeyA: "id:u1",
              authorKeyB: "id:u2",
              authorEmailA: "a@example.com",
              authorEmailB: "b@example.com",
              authorNameA: "Author A",
              authorNameB: null,
              authorLabelA: "a@example.com",
              authorLabelB: "b@example.com",
              jaccardPercent: 42.5,
              previewA: "Hello world preview",
              previewB: "Hello there preview",
            },
          ],
          authorSummaries: [],
        },
      },
    ],
    ...overrides,
  };
}

describe("similarityCheckProjectReportHref", () => {
  it("builds preview report URL with scope and tryouts flag", () => {
    expect(
      similarityCheckProjectReportHref({
        project: "tryouts",
        scope: "user",
        minPercent: 30,
        includeTryouts: true,
        autoprint: true,
      }),
    ).toBe(
      "/special-projects/similarity-check/report?project=tryouts&scope=user&min=30&includeTryouts=1&autoprint=1",
    );
  });
});

describe("similarityCheckProjectReportPrintHref", () => {
  it("builds API print HTML URL", () => {
    expect(
      similarityCheckProjectReportPrintHref({
        project: "tryouts",
        scope: "environment",
        minPercent: 60,
        includeTryouts: true,
        autoprint: true,
      }),
    ).toBe(
      "/api/special-projects/similarity-check/report?project=tryouts&scope=environment&min=60&includeTryouts=1&autoprint=1",
    );
  });
});

describe("buildPromptSimilarityProjectReportHtml", () => {
  it("includes project title, env section, and pair row", () => {
    const html = buildPromptSimilarityProjectReportHtml(
      minimalReport(),
      "test-report",
    );
    expect(html).toContain("Prompt similarity — Tryouts");
    expect(html).toContain("<h2>Harbor</h2>");
    expect(html).toContain("task_a");
    expect(html).toContain("42.5%");
    expect(html).toContain("a@example.com");
    expect(html).toContain("Prompt excerpts");
    expect(html).not.toContain("motion.div");
  });

  it("omits author column in per-author mode", () => {
    const html = buildPromptSimilarityProjectReportHtml(
      minimalReport({ scope: "user", scopeLabel: "Per author" }),
      "test-report",
    );
    expect(html).not.toContain("<th>Authors</th>");
  });
});
