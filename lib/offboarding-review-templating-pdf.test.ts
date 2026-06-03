import { describe, expect, it } from "vitest";
import {
  buildOffboardingTemplatingPdfInput,
  buildOffboardingTemplatingReportHtml,
} from "@/lib/offboarding-review-templating-pdf";
import { buildOffboardingTemplatingSnapshot } from "@/lib/offboarding-review-templating";
import type { UserTaskAuthenticityTaskResult } from "@/lib/user-task-authenticity-types";

function task(
  id: string,
  text: string,
  overrides?: Partial<UserTaskAuthenticityTaskResult>,
): UserTaskAuthenticityTaskResult {
  return {
    id,
    sourceIndex: 0,
    title: null,
    createdBy: "user-1",
    project: "Finance (finance)",
    environment: "harbor",
    createdAtIso: "2026-03-01T00:00:00.000Z",
    aht: null,
    text,
    textPreview: text.slice(0, 80),
    deterministicScore: 10,
    risk: "low",
    signals: [],
    nearestNeighbor: null,
    templateGroupSize: 1,
    llm: null,
    llmReviews: [],
    ...overrides,
  };
}

describe("offboarding templating pdf", () => {
  it("renders summary, shared openings, and suspected task markers", () => {
    const sharedOpening =
      "You are working in the Harbor environment. Complete the following workflow step by step using the standard template format for all submissions.";
    const tasks = [
      task("task-a", `${sharedOpening} First variant ending here.`, {
        templateGroupSize: 2,
        signals: [{ kind: "templated", score: 45, label: "Template", evidence: ["shared opening"] }],
      }),
      task("task-b", `${sharedOpening} Second variant ending here.`, {
        templateGroupSize: 2,
      }),
      task("task-c", "Completely different prompt structure for task C."),
    ];
    const summary = buildOffboardingTemplatingSnapshot(
      tasks,
      "2026-05-26T12:00:00.000Z",
      null,
    );
    const report = buildOffboardingTemplatingPdfInput({
      tasks,
      summary,
      displayName: "Jane Doe",
    });
    const html = buildOffboardingTemplatingReportHtml(report);

    expect(html).toContain("Templating analysis report");
    expect(html).toContain("Jane Doe");
    expect(html).toContain("Shared opening templates");
    expect(html).toContain("Suspected");
    expect(html).toContain("Finance (finance)");
  });
});
