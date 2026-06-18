import { describe, expect, it } from "vitest";

import { buildDiscardedTaskWritersPdfHtml } from "@/lib/discarded-task-writers-pdf";
import type { DiscardedTaskWritersReport } from "@/lib/discarded-task-writers-types";

function minimalReport(
  overrides: Partial<DiscardedTaskWritersReport> = {},
): DiscardedTaskWritersReport {
  return {
    projectFilter: "long-horizon",
    projectLabel: "long-horizon",
    windowDays: 7,
    windowStartIso: "2026-06-02T12:00:00.000Z",
    windowEndIso: "2026-06-09T12:00:00.000Z",
    minDiscardedCount: 2,
    generatedAtIso: "2026-06-09T12:00:00.000Z",
    totalDiscardedTasksInWindow: 3,
    totalHighRevisionTasksInWindow: 1,
    discardedWritersMatchingThreshold: 1,
    highRevisionWritersCount: 1,
    discardedWriters: [
      {
        authorKey: "writer-a",
        displayName: "Writer A",
        email: "writer-a@example.com",
        discardedCount: 2,
        tasks: [
          {
            promptId: "p1",
            sourceKey: "task_abc",
            envKey: "quickbooks",
            envLabel: "Quickbooks",
            lifecycleLabel: "Discarded",
            createdAtIso: "2026-06-08T10:00:00.000Z",
            sourceCreatedIso: "2026-06-08T10:00:00.000Z",
            revisionCount: 2,
            highRevision: false,
          },
          {
            promptId: "p2",
            sourceKey: "task_def",
            envKey: "fos-hr",
            envLabel: "FOS HR",
            lifecycleLabel: "Discarded",
            createdAtIso: "2026-06-07T10:00:00.000Z",
            sourceCreatedIso: "2026-06-07T10:00:00.000Z",
            revisionCount: 2,
            highRevision: false,
          },
        ],
      },
    ],
    highRevisionWriters: [
      {
        authorKey: "writer-b",
        displayName: "Writer B",
        email: null,
        highRevisionCount: 1,
        tasks: [
          {
            promptId: "p3",
            sourceKey: "task_high",
            envKey: "quickbooks",
            envLabel: "Quickbooks",
            lifecycleLabel: "Production",
            createdAtIso: "2026-06-08T09:00:00.000Z",
            sourceCreatedIso: "2026-06-08T09:00:00.000Z",
            revisionCount: 4,
            highRevision: true,
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe("buildDiscardedTaskWritersPdfHtml", () => {
  it("includes both writer categories and print script", () => {
    const html = buildDiscardedTaskWritersPdfHtml({ report: minimalReport() });

    expect(html).toContain("Discarded task writers");
    expect(html).toContain("Multiple discarded tasks");
    expect(html).toContain("High-revision tasks");
    expect(html).toContain("Writer A");
    expect(html).toContain("Writer B");
    expect(html).toContain("task_abc");
    expect(html).toContain("task_high");
    expect(html).toContain("4 (&gt;2)");
    expect(html).toContain("window.print");
  });

  it("shows empty states when a category has no writers", () => {
    const html = buildDiscardedTaskWritersPdfHtml({
      report: minimalReport({
        discardedWriters: [],
        discardedWritersMatchingThreshold: 0,
        highRevisionWriters: [],
        highRevisionWritersCount: 0,
        totalHighRevisionTasksInWindow: 0,
      }),
    });

    expect(html).toContain("No writers matched the discarded-task threshold");
    expect(html).toContain("No writers had high-revision tasks");
  });
});
