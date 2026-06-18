import { describe, expect, it } from "vitest";
import { emptyOffboardingSlackReactionFlagSummary } from "@/lib/offboarding-review-slack-reaction-flags";
import type { OffboardingSlackThreadAnalysis } from "@/lib/offboarding-review-slack-thread-analysis";
import { offboardingSlackThreadHasNoReactionFlags } from "@/lib/offboarding-review-slack-no-reaction-report";

function analysisWithFlags(flagCount: number): OffboardingSlackThreadAnalysis {
  const summary = emptyOffboardingSlackReactionFlagSummary();
  if (flagCount > 0) {
    summary.flags = [
      {
        kind: "warn",
        label: "Warn",
        emoji: ":large_yellow_circle:",
        count: 1,
      },
    ];
    summary.primaryStatusFlag = "warn";
  }
  return {
    threadTs: "1717200000.000000",
    threadRootTsSec: 1_717_200_000,
    threadUrl: "https://example.com/thread",
    flags: summary,
    flagTimings: [],
  };
}

describe("offboardingSlackThreadHasNoReactionFlags", () => {
  it("returns true when a thread has no reaction flags", () => {
    expect(offboardingSlackThreadHasNoReactionFlags(analysisWithFlags(0))).toBe(true);
  });

  it("returns false when a thread has reaction flags", () => {
    expect(offboardingSlackThreadHasNoReactionFlags(analysisWithFlags(1))).toBe(false);
  });
});
