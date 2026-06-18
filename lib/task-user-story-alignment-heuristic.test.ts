import { describe, expect, it } from "vitest";
import {
  heuristicMisalignmentFlag,
  isMisalignedVerdict,
  userStoryKeywordCoveragePercent,
} from "@/lib/task-user-story-alignment-heuristic";

describe("task user story alignment heuristic", () => {
  it("scores keyword coverage from story terms present in prompt", () => {
    const coverage = userStoryKeywordCoveragePercent(
      "Open QuickBooks and reconcile the March checking account transactions.",
      "As an accountant, I want to reconcile checking transactions in QuickBooks.",
    );
    expect(coverage).toBeGreaterThan(0);
  });

  it("flags low coverage below threshold", () => {
    expect(
      heuristicMisalignmentFlag({
        keywordCoveragePercent: 10,
        lexicalOverlapPercent: 5,
        minKeywordCoveragePercent: 20,
      }),
    ).toBe(true);
  });

  it("treats weak and contradicts as misaligned", () => {
    expect(isMisalignedVerdict("weak")).toBe(true);
    expect(isMisalignedVerdict("contradicts")).toBe(true);
    expect(isMisalignedVerdict("strong")).toBe(false);
  });
});
