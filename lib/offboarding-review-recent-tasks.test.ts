import { describe, expect, it } from "vitest";
import { mergeRecentTasksPrioritizingFlagged } from "@/lib/offboarding-review-recent-tasks";
import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";

function task(id: string): FleetRecentTaskSummary {
  return {
    id,
    key: `TASK-${id}`,
    taskLifecycleStatus: "production",
    taskModality: null,
    createdAt: null,
    envKey: null,
    projectName: null,
    projectKey: null,
    currentVersionNo: 1,
    versionCount: 2,
    feedbackCount: 1,
    timeline: [],
  };
}

describe("mergeRecentTasksPrioritizingFlagged", () => {
  it("always includes flagged tasks before standard tasks up to maxTasks", () => {
    const flagged = [task("flag-1"), task("flag-2")];
    const standard = [task("std-1"), task("std-2"), task("std-3")];
    const merged = mergeRecentTasksPrioritizingFlagged(flagged, standard, 3);
    expect(merged.map((row) => row.id)).toEqual(["flag-1", "flag-2", "std-1"]);
  });

  it("dedupes when standard overlaps flagged", () => {
    const flagged = [task("shared")];
    const standard = [task("shared"), task("other")];
    const merged = mergeRecentTasksPrioritizingFlagged(flagged, standard, 10);
    expect(merged.map((row) => row.id)).toEqual(["shared", "other"]);
  });
});
