import { describe, expect, it } from "vitest";
import {
  buildOffboardingSimilarityPdfInput,
  buildOffboardingSimilarityReportHtml,
} from "@/lib/offboarding-review-similarity-pdf";
import { buildOffboardingSimilaritySnapshot } from "@/lib/offboarding-review-similarity";
import type { PromptSimilarityCheckResult } from "@/lib/prompt-similarity-check";

function result(overrides?: Partial<PromptSimilarityCheckResult>): PromptSimilarityCheckResult {
  return {
    scope: "environment",
    projectFilter: "all",
    envFilter: "all",
    minJaccardPercent: 25,
    targetUserId: "user-1",
    targetUserLabel: "Jane Doe",
    targetUserTaskCount: 3,
    datasetTaskCount: 120,
    scopeDiagnostics: {
      libraryTotal: 200,
      matchProjectCount: 150,
      matchProjectEnvCount: 150,
      matchProductionCount: 123,
      nonProductionExcludedCount: 27,
      tryoutsExcludedCount: 0,
      envCountsInProject: [],
    },
    promptCount: 123,
    comparablePromptCount: 3,
    emptyTextCount: 0,
    pairsCompared: 360,
    pairCount: 1,
    cappedPairs: false,
    skippedTryouts: false,
    maxOverlapPercent: 42,
    pairs: [
      {
        promptAId: "prompt-a",
        promptBId: "prompt-b",
        sourceKeyA: "finance/harbor/task-a",
        sourceKeyB: "finance/harbor/task-b",
        authorKeyA: "id:user-1",
        authorKeyB: "id:user-2",
        authorEmailA: "jane@example.com",
        authorEmailB: "other@example.com",
        authorNameA: "Jane Doe",
        authorNameB: "Other Author",
        authorLabelA: "Jane Doe",
        authorLabelB: "Other Author",
        jaccardPercent: 42,
        previewA: "User prompt excerpt about workflow steps.",
        previewB: "Matched prompt excerpt about workflow steps.",
      },
    ],
    authorSummaries: [
      {
        authorKey: "id:user-2",
        authorLabel: "Other Author",
        promptCount: 12,
        pairCount: 1,
      },
    ],
    ...overrides,
  };
}

describe("offboarding similarity pdf", () => {
  it("renders summary, diagnostics, and overlapping pairs", () => {
    const checkResult = result();
    const summary = buildOffboardingSimilaritySnapshot(
      checkResult,
      "2026-05-26T12:00:00.000Z",
      null,
    );
    const report = buildOffboardingSimilarityPdfInput({
      userId: "user-1",
      email: "jane@example.com",
      displayName: "Jane Doe",
      summary,
      result: checkResult,
    });
    const html = buildOffboardingSimilarityReportHtml(report);

    expect(html).toContain("Prompt similarity analysis report");
    expect(html).toContain("Jane Doe");
    expect(html).toContain("Overlapping pairs");
    expect(html).toContain("finance/harbor/task-a");
    expect(html).toContain("Other Author");
    expect(html).toContain("Matched authors");
  });

  it("shows a note when no pairs meet the threshold", () => {
    const checkResult = result({ pairs: [], pairCount: 0, maxOverlapPercent: 18 });
    const summary = buildOffboardingSimilaritySnapshot(
      checkResult,
      "2026-05-26T12:00:00.000Z",
      null,
    );
    const html = buildOffboardingSimilarityReportHtml(
      buildOffboardingSimilarityPdfInput({
        userId: "user-1",
        summary,
        result: checkResult,
      }),
    );

    expect(html).toContain("No pairs met the 25% overlap threshold");
    expect(html).toContain("Highest overlap in scope was 18%");
  });
});
