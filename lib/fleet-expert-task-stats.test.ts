import { describe, expect, it } from "vitest";
import {
  parseFleetExpertTaskStatsResponse,
} from "@/lib/fleet-expert-task-stats";
import { formatAvgCreationTimePerTask } from "@/lib/offboarding-review-shared";

describe("fleet expert task stats", () => {
  it("parses avgCreationTimeSeconds from Fleet RSC payload", () => {
    const body = [
      '0:{"a":"$@1","f":"","q":"","i":false,"b":"0J6s87ts4QfKI40pINtqY"}',
      '1:{"totalSubmissions":28,"tasksCompleted":16,"acceptanceRate":84,"tasksNeedingReview":0,"avgCreationTimeSeconds":4100.634285714285}',
    ].join("\n");

    expect(parseFleetExpertTaskStatsResponse(body)).toEqual({
      totalSubmissions: 28,
      tasksCompleted: 16,
      acceptanceRate: 84,
      tasksNeedingReview: 0,
      avgCreationTimeSeconds: 4100.634285714285,
    });
  });

  it("finds stats nested in alternate RSC chunk ids", () => {
    const body = [
      '0:{"a":"$@1","f":"","q":"","i":false,"b":"abc"}',
      '2:{"data":{"totalSubmissions":5,"tasksCompleted":3,"acceptanceRate":90,"tasksNeedingReview":0,"avgCreationTimeSeconds":120.5}}',
    ].join("\n");

    expect(parseFleetExpertTaskStatsResponse(body)).toEqual({
      totalSubmissions: 5,
      tasksCompleted: 3,
      acceptanceRate: 90,
      tasksNeedingReview: 0,
      avgCreationTimeSeconds: 120.5,
    });
  });

  it("formats average creation time for dashboard display", () => {
    expect(formatAvgCreationTimePerTask(null)).toBe("—");
    expect(formatAvgCreationTimePerTask(45)).toBe("45s");
    expect(formatAvgCreationTimePerTask(4100.634285714285)).toBe("1h 8m");
  });
});
