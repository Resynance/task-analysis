import { describe, expect, it } from "vitest";
import {
  getPassAtKFromExtra,
  passAtKReportScoreFromExtra,
} from "@/lib/pass-at-k-from-extra";

describe("passAtKReportScoreFromExtra", () => {
  it("uses stored report score when fleet pass rate is present", () => {
    expect(
      passAtKReportScoreFromExtra({
        pass_at_k_fleet_pass_rate: 0.8,
        pass_at_k_score: 0.2,
      }),
    ).toBe(0.2);
  });

  it("inverts legacy rows that only stored Fleet pass rate", () => {
    expect(
      passAtKReportScoreFromExtra({
        pass_at_k_score: 0.8,
      }),
    ).toBeCloseTo(0.2);
  });
});

describe("getPassAtKFromExtra", () => {
  it("returns inverted score for legacy extra", () => {
    const { passAtKScore } = getPassAtKFromExtra({ pass_at_k_score: 0.25 });
    expect(passAtKScore).toBeCloseTo(0.75);
  });
});
