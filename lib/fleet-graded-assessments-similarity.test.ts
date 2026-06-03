import { describe, expect, it } from "vitest";

import type { FleetGradedAssessmentsExport } from "@/lib/fleet-graded-assessments";
import {
  parseFleetGradedSimilarityMinPercent,
  runFleetGradedAssessmentsSimilarityCheck,
  shouldRunFleetGradedSimilarity,
} from "@/lib/fleet-graded-assessments-similarity";

function row(
  id: string,
  email: string,
  prompt: string,
  name: string | null = "Writer",
): FleetGradedAssessmentsExport["assessments"][0] {
  return {
    assessmentId: id,
    writerName: name,
    writerEmail: email,
    cohortLabel: "C",
    submittedPrompt: prompt,
    scoreNumerator: 1,
    scoreDenominator: 52,
    gradedAtIso: null,
    gradePath: `/work/assessments/grade/${id}`,
  };
}

describe("runFleetGradedAssessmentsSimilarityCheck", () => {
  it("finds a high-overlap pair between two long similar prompts", () => {
    const base =
      "Book me two concert tickets for Taylor Swift in Seattle in May 2026 using my saved payment method and email me the confirmation number.";
    const data: FleetGradedAssessmentsExport = {
      exportedAt: "t",
      sourceUrl: "u",
      baseUrl: "https://www.fleetai.com",
      rowCount: 3,
      emailFilter: [],
      fetchLimit: null,
      withDetails: false,
      assessments: [
        row("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "a@x.com", `${base} Extra words one two.`),
        row("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", "b@y.com", `${base} Extra words three four.`),
        row("cccccccc-cccc-cccc-cccc-cccccccccccc", "c@z.com", "Completely different topic about pizza delivery."),
      ],
    };
    const r = runFleetGradedAssessmentsSimilarityCheck(data, { minJaccardPercent: 15, maxPairs: 50 });
    expect(r.comparableCount).toBe(3);
    expect(r.pairCount).toBeGreaterThanOrEqual(1);
    const top = r.pairs[0]!;
    expect(
      (top.assessmentIdA === "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" &&
        top.assessmentIdB === "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb") ||
        (top.assessmentIdB === "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" &&
          top.assessmentIdA === "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"),
    ).toBe(true);
    expect(top.jaccardPercent).toBeGreaterThan(15);
  });
});

describe("parseFleetGradedSimilarityMinPercent", () => {
  it("defaults invalid to 25", () => {
    expect(parseFleetGradedSimilarityMinPercent(undefined)).toBe(25);
    expect(parseFleetGradedSimilarityMinPercent("")).toBe(25);
    expect(parseFleetGradedSimilarityMinPercent("40")).toBe(40);
    expect(parseFleetGradedSimilarityMinPercent("150")).toBe(100);
  });
});

describe("shouldRunFleetGradedSimilarity", () => {
  it("accepts common truthy tokens", () => {
    expect(shouldRunFleetGradedSimilarity("1")).toBe(true);
    expect(shouldRunFleetGradedSimilarity("true")).toBe(true);
    expect(shouldRunFleetGradedSimilarity(undefined)).toBe(false);
    expect(shouldRunFleetGradedSimilarity("0")).toBe(false);
  });
});
