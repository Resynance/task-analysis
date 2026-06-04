import { describe, expect, it } from "vitest";
import {
  computeFirstDraftAhtByEnvironment,
  firstDraftAhtGroupKey,
  firstDraftAhtGroupLabel,
  overallFirstDraftAhtSeconds,
  problemCreationTimeSecondsFromMetadata,
} from "@/lib/fleet-expert-first-draft-aht";

describe("problemCreationTimeSecondsFromMetadata", () => {
  it("reads problem_creation_time from task metadata", () => {
    expect(
      problemCreationTimeSecondsFromMetadata({
        problem_creation_time: 715.93,
      }),
    ).toBe(715.93);
    expect(problemCreationTimeSecondsFromMetadata(null)).toBeNull();
  });
});

describe("computeFirstDraftAhtByEnvironment", () => {
  it("groups first-draft samples by project and averages durations", () => {
    const buckets = computeFirstDraftAhtByEnvironment([
      {
        taskId: "a",
        envKey: "finance_lh",
        projectKey: "finance_long_horizon",
        projectName: "Long-Horizon",
        creationTimeSeconds: 36 * 60,
      },
      {
        taskId: "b",
        envKey: "finance_lh",
        projectKey: "finance_long_horizon",
        projectName: "Long-Horizon",
        creationTimeSeconds: 30 * 60,
      },
      {
        taskId: "c",
        envKey: "funnel",
        projectKey: "funnel",
        projectName: "Funnel",
        creationTimeSeconds: 20 * 60,
      },
    ]);

    expect(buckets).toEqual([
      {
        groupKey: "finance_long_horizon",
        label: "Long-Horizon",
        avgCreationTimeSeconds: 33 * 60,
        taskCount: 2,
      },
      {
        groupKey: "funnel",
        label: "Funnel",
        avgCreationTimeSeconds: 20 * 60,
        taskCount: 1,
      },
    ]);
    expect(overallFirstDraftAhtSeconds(buckets)).toBe((33 * 60 * 2 + 20 * 60) / 3);
  });

  it("falls back to env key when project is missing", () => {
    expect(
      firstDraftAhtGroupKey({ envKey: "harbor", projectKey: null }),
    ).toBe("harbor");
    expect(
      firstDraftAhtGroupLabel({
        envKey: "harbor",
        projectKey: null,
        projectName: null,
      }),
    ).toBe("Harbor");
  });
});
