import { describe, expect, it } from "vitest";
import { resolveRelevantTaskIdsFromOffboardingStore } from "@/lib/offboarding-review-relevant-task-ids-store";

describe("resolveRelevantTaskIdsFromOffboardingStore", () => {
  it("returns empty when user is not on roster files", () => {
    expect(
      resolveRelevantTaskIdsFromOffboardingStore({
        userId: "nonexistent-user-id-000",
        email: "nobody@example.com",
        roster: "task_writers",
      }),
    ).toEqual([]);
  });
});
