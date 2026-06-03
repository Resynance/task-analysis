import { describe, expect, it } from "vitest";
import {
  isProductionLifecycleFromPromptExtra,
  isProductionTaskLifecycleStatus,
} from "@/lib/task-lifecycle";

describe("isProductionTaskLifecycleStatus", () => {
  it("matches production case-insensitively", () => {
    expect(isProductionTaskLifecycleStatus("production")).toBe(true);
    expect(isProductionTaskLifecycleStatus("Production")).toBe(true);
  });

  it("rejects other lifecycles", () => {
    expect(isProductionTaskLifecycleStatus("staging")).toBe(false);
    expect(isProductionTaskLifecycleStatus(null)).toBe(false);
  });
});

describe("isProductionLifecycleFromPromptExtra", () => {
  it("reads task_lifecycle_status from prompt extra", () => {
    expect(
      isProductionLifecycleFromPromptExtra({
        task_lifecycle_status: "production",
      }),
    ).toBe(true);
    expect(
      isProductionLifecycleFromPromptExtra({
        task_lifecycle_status: "staging",
      }),
    ).toBe(false);
    expect(isProductionLifecycleFromPromptExtra({})).toBe(false);
  });
});
