import { describe, expect, it } from "vitest";
import { lifecycleMatchesFilter } from "@/lib/task-lifecycle-filter";

describe("prompt-similarity-check production filter", () => {
  it("includes only explicit production lifecycle", () => {
    expect(
      lifecycleMatchesFilter(
        { task_lifecycle_status: "production" },
        "production",
      ),
    ).toBe(true);
    expect(
      lifecycleMatchesFilter(
        { task_lifecycle_status: "Production" },
        "production",
      ),
    ).toBe(true);
    expect(lifecycleMatchesFilter({ task_lifecycle_status: "draft" }, "production")).toBe(
      false,
    );
    expect(lifecycleMatchesFilter({}, "production")).toBe(false);
  });
});
