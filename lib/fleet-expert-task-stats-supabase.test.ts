import { describe, expect, it } from "vitest";
import { problemCreationTimeSecondsFromMetadata } from "@/lib/fleet-expert-task-stats-supabase";

describe("fleet expert task stats supabase fallback", () => {
  it("reads problem_creation_time from task metadata", () => {
    expect(
      problemCreationTimeSecondsFromMetadata({
        problem_creation_time: 715.93,
        instance_id: "abc",
      }),
    ).toBe(715.93);
    expect(problemCreationTimeSecondsFromMetadata(null)).toBeNull();
    expect(problemCreationTimeSecondsFromMetadata({})).toBeNull();
  });
});
