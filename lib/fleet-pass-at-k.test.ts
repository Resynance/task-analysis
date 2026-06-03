import { describe, expect, it } from "vitest";
import {
  accumulateSessionStats,
  fleetPassRateFromStats,
  passAtKReportScoreFromStats,
} from "@/lib/fleet-pass-at-k";

describe("fleet pass@k", () => {
  it("matches Fleet datasets UI session bucketing", () => {
    const stats = accumulateSessionStats([
      {
        eval_task: "t1",
        status: "errored",
        verifier_executions: null,
      },
      {
        eval_task: "t1",
        status: "completed",
        verifier_executions: { success: true },
      },
      {
        eval_task: "t1",
        status: "completed",
        verifier_executions: { success: false },
      },
      {
        eval_task: "t1",
        status: "completed",
        verifier_executions: null,
      },
    ]).get("t1")!;

    expect(stats.sessionCount).toBe(4);
    expect(stats.passedCount).toBe(1);
    expect(stats.failedCount).toBe(2);
    expect(stats.pendingCount).toBe(1);
    expect(fleetPassRateFromStats(stats)).toBeCloseTo(0.25);
    expect(passAtKReportScoreFromStats(stats)).toBeCloseTo(0.75);
  });
});
