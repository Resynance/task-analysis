import { describe, expect, it } from "vitest";

import {
  isHighRevisionCount,
  revisionCountFromPromptMeta,
} from "@/lib/discarded-task-writers-revisions";
import type { PromptLibraryMetaRow } from "@/lib/prompt-library-page";

function row(
  partial: Partial<PromptLibraryMetaRow> & Pick<PromptLibraryMetaRow, "id" | "extra">,
): PromptLibraryMetaRow {
  return {
    projectKey: "long-horizon",
    envKey: null,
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

describe("discarded-task-writers-revisions", () => {
  it("reads revision count from versionNo and extra", () => {
    expect(
      revisionCountFromPromptMeta(
        row({ id: "t1", extra: { task_lifecycle_status: "discarded" }, versionNo: 2 }),
      ),
    ).toBe(2);
    expect(
      revisionCountFromPromptMeta(
        row({
          id: "t2",
          extra: {
            task_lifecycle_status: "discarded",
            eval_task_versions: { version_no: 4 },
          },
        }),
      ),
    ).toBe(4);
  });

  it("flags counts greater than two revisions", () => {
    expect(isHighRevisionCount(2)).toBe(false);
    expect(isHighRevisionCount(3)).toBe(true);
    expect(isHighRevisionCount(null)).toBe(false);
  });
});
