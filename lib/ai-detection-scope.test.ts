import { describe, expect, it } from "vitest";
import { isAiDetectionScopedRow, promptCreatedAt } from "@/lib/ai-detection-scope";
import type { PromptLibraryMetaRow } from "@/lib/prompt-library-page";

function meta(
  partial: Partial<PromptLibraryMetaRow> & Pick<PromptLibraryMetaRow, "id" | "extra">,
): PromptLibraryMetaRow {
  return {
    projectKey: "finance_long_horizon",
    envKey: "quickbooks",
    guidelineId: "g1",
    createdAt: new Date("2026-06-01T12:00:00.000Z"),
    analyzedAt: null,
    score: null,
    rationale: null,
    sourceKey: partial.id,
    sourceId: partial.id,
    taskModality: null,
    sourceCreated: new Date("2026-06-01T12:00:00.000Z"),
    versionNo: null,
    ...partial,
  };
}

describe("ai-detection-scope", () => {
  it("uses sourceCreated when present", () => {
    const row = meta({
      id: "t1",
      extra: {},
      sourceCreated: new Date("2026-06-03T10:00:00.000Z"),
      createdAt: new Date("2026-05-01T10:00:00.000Z"),
    });
    expect(promptCreatedAt(row).toISOString()).toBe("2026-06-03T10:00:00.000Z");
  });

  it("includes production tasks inside the window", () => {
    const windowStart = new Date("2026-05-28T00:00:00.000Z");
    const windowEnd = new Date("2026-06-04T23:59:59.000Z");
    expect(
      isAiDetectionScopedRow({
        extra: { task_lifecycle_status: "production" },
        projectKey: "finance_long_horizon",
        sourceCreated: new Date("2026-06-01T12:00:00.000Z"),
        createdAt: new Date("2026-06-01T12:00:00.000Z"),
        windowStart,
        windowEnd,
      }),
    ).toBe(true);
  });

  it("excludes draft, discarded, tryouts, and out-of-window tasks", () => {
    const windowStart = new Date("2026-05-28T00:00:00.000Z");
    const windowEnd = new Date("2026-06-04T23:59:59.000Z");
    const base = {
      projectKey: "finance_long_horizon",
      sourceCreated: new Date("2026-06-01T12:00:00.000Z"),
      createdAt: new Date("2026-06-01T12:00:00.000Z"),
      windowStart,
      windowEnd,
    };

    expect(
      isAiDetectionScopedRow({ ...base, extra: { task_lifecycle_status: "draft" } }),
    ).toBe(false);
    expect(
      isAiDetectionScopedRow({ ...base, extra: { task_lifecycle_status: "discarded" } }),
    ).toBe(false);
    expect(
      isAiDetectionScopedRow({
        ...base,
        projectKey: "tryouts",
        extra: { task_lifecycle_status: "production" },
      }),
    ).toBe(false);
    expect(
      isAiDetectionScopedRow({
        ...base,
        sourceCreated: new Date("2026-05-01T12:00:00.000Z"),
        extra: { task_lifecycle_status: "production" },
      }),
    ).toBe(false);
  });
});
