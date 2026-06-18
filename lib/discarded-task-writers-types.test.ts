import { describe, expect, it } from "vitest";

import { normalizeDiscardedTaskWritersReport } from "@/lib/discarded-task-writers-types";

describe("normalizeDiscardedTaskWritersReport", () => {
  it("passes through the current report shape", () => {
    const report = normalizeDiscardedTaskWritersReport({
      projectFilter: "long-horizon",
      projectLabel: "long-horizon",
      windowDays: 7,
      windowStartIso: "2026-06-01T00:00:00.000Z",
      windowEndIso: "2026-06-08T00:00:00.000Z",
      minDiscardedCount: 2,
      generatedAtIso: "2026-06-08T00:00:00.000Z",
      totalDiscardedTasksInWindow: 2,
      totalHighRevisionTasksInWindow: 1,
      discardedWritersMatchingThreshold: 1,
      highRevisionWritersCount: 1,
      discardedWriters: [
        {
          authorKey: "writer-a",
          displayName: "Writer A",
          email: null,
          discardedCount: 2,
          tasks: [],
        },
      ],
      highRevisionWriters: [
        {
          authorKey: "writer-b",
          displayName: "Writer B",
          email: null,
          highRevisionCount: 1,
          tasks: [],
        },
      ],
    });

    expect(report.discardedWriters).toHaveLength(1);
    expect(report.highRevisionWriters).toHaveLength(1);
  });

  it("maps legacy writers into the two-category shape using revision counts", () => {
    const report = normalizeDiscardedTaskWritersReport({
      projectFilter: "long-horizon",
      projectLabel: "long-horizon",
      windowDays: 7,
      windowStartIso: "2026-06-01T00:00:00.000Z",
      windowEndIso: "2026-06-08T00:00:00.000Z",
      minDiscardedCount: 2,
      generatedAtIso: "2026-06-08T00:00:00.000Z",
      totalDiscardedTasksInWindow: 2,
      totalLowRevisionTasksInWindow: 1,
      writersMatchingThreshold: 1,
      writers: [
        {
          authorKey: "writer-a",
          displayName: "Writer A",
          email: null,
          discardedCount: 2,
          lowRevisionCount: 1,
          tasks: [
            {
              promptId: "p1",
              sourceKey: "task_1",
              envKey: null,
              envLabel: "Unknown",
              lifecycleLabel: "Discarded",
              createdAtIso: "2026-06-07T00:00:00.000Z",
              sourceCreatedIso: null,
              revisionCount: 2,
              highRevision: false,
            },
            {
              promptId: "p2",
              sourceKey: "task_2",
              envKey: null,
              envLabel: "Unknown",
              lifecycleLabel: "Discarded",
              createdAtIso: "2026-06-06T00:00:00.000Z",
              sourceCreatedIso: null,
              revisionCount: 4,
              highRevision: true,
            },
          ],
        },
      ],
    });

    expect(report.discardedWriters).toHaveLength(1);
    expect(report.discardedWritersMatchingThreshold).toBe(1);
    expect(report.highRevisionWriters).toHaveLength(1);
    expect(report.highRevisionWriters[0]?.tasks).toHaveLength(1);
    expect(report.highRevisionWriters[0]?.tasks[0]?.promptId).toBe("p2");
  });
});
