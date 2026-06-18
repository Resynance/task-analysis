import { describe, expect, it } from "vitest";

import {
  buildDiscardedTaskWritersReport,
  isDiscardedTaskLifecycleStatus,
  listDiscardedTaskWritersProjectAuthors,
} from "@/lib/discarded-task-writers-report";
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

describe("discarded-task-writers-report", () => {
  it("detects discarded lifecycle slug", () => {
    expect(isDiscardedTaskLifecycleStatus("discarded")).toBe(true);
    expect(isDiscardedTaskLifecycleStatus("Discarded")).toBe(true);
    expect(isDiscardedTaskLifecycleStatus("production")).toBe(false);
  });

  it("treats long-horizon and finance_long_horizon as the same project", async () => {
    const rows: PromptLibraryMetaRow[] = [
      meta({
        id: "t1",
        projectKey: "finance_long_horizon",
        extra: {
          created_by: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          task_lifecycle_status: "discarded",
        },
        sourceCreated: new Date("2026-06-03T10:00:00.000Z"),
      }),
      meta({
        id: "t2",
        projectKey: "long-horizon",
        extra: {
          created_by: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          task_lifecycle_status: "discarded",
        },
        sourceCreated: new Date("2026-06-02T10:00:00.000Z"),
      }),
    ];

    const prisma = {
      prompt: {
        findMany: async () =>
          rows.map((row) => ({
            id: row.id,
            projectKey: row.projectKey,
            envKey: row.envKey,
            guidelineId: row.guidelineId,
            extra: row.extra,
            createdAt: row.createdAt,
            analyzedAt: row.analyzedAt,
            score: row.score,
            rationale: row.rationale,
            sourceKey: row.sourceKey,
            sourceId: row.sourceId,
            taskModality: row.taskModality,
            sourceCreated: row.sourceCreated,
            versionNo: row.versionNo,
          })),
      },
    } as never;

    const report = await buildDiscardedTaskWritersReport(prisma, {
      projectFilter: "long-horizon",
      now: new Date("2026-06-04T12:00:00.000Z"),
      windowDays: 7,
      minDiscardedCount: 2,
    });

    expect(report.totalDiscardedTasksInWindow).toBe(2);
    expect(report.discardedWriters).toHaveLength(1);
    expect(report.discardedWriters[0]?.discardedCount).toBe(2);
  });

  it("lists distinct Fleet authors for a project", async () => {
    const rows: PromptLibraryMetaRow[] = [
      meta({
        id: "t1",
        extra: {
          created_by: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          created_by_name: "Writer A",
          task_lifecycle_status: "production",
        },
      }),
      meta({
        id: "t2",
        extra: {
          created_by: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          created_by_name: "Writer A",
          task_lifecycle_status: "discarded",
        },
      }),
      meta({
        id: "t3",
        extra: {
          created_by: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
          created_by_name: "Writer B",
          task_lifecycle_status: "staging",
        },
        projectKey: "other_project",
      }),
    ];

    const prisma = {
      prompt: {
        findMany: async () =>
          rows.map((row) => ({
            id: row.id,
            projectKey: row.projectKey,
            envKey: row.envKey,
            guidelineId: row.guidelineId,
            extra: row.extra,
            createdAt: row.createdAt,
            analyzedAt: row.analyzedAt,
            score: row.score,
            rationale: row.rationale,
            sourceKey: row.sourceKey,
            sourceId: row.sourceId,
            taskModality: row.taskModality,
            sourceCreated: row.sourceCreated,
            versionNo: row.versionNo,
          })),
      },
    } as never;

    const authors = await listDiscardedTaskWritersProjectAuthors(
      prisma,
      "finance_long_horizon",
    );

    expect(authors).toHaveLength(1);
    expect(authors[0]?.userId).toBe("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
  });

  it("resolves writer display names from the user id map", async () => {
    const now = new Date("2026-06-04T12:00:00.000Z");
    const rows: PromptLibraryMetaRow[] = [
      meta({
        id: "t1",
        extra: {
          created_by: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          task_lifecycle_status: "discarded",
        },
        sourceCreated: new Date("2026-06-03T10:00:00.000Z"),
      }),
      meta({
        id: "t2",
        extra: {
          created_by: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          task_lifecycle_status: "discarded",
        },
        sourceCreated: new Date("2026-06-02T10:00:00.000Z"),
      }),
    ];

    const prisma = {
      prompt: {
        findMany: async () =>
          rows.map((row) => ({
            id: row.id,
            projectKey: row.projectKey,
            envKey: row.envKey,
            guidelineId: row.guidelineId,
            extra: row.extra,
            createdAt: row.createdAt,
            analyzedAt: row.analyzedAt,
            score: row.score,
            rationale: row.rationale,
            sourceKey: row.sourceKey,
            sourceId: row.sourceId,
            taskModality: row.taskModality,
            sourceCreated: row.sourceCreated,
            versionNo: row.versionNo,
          })),
      },
    } as never;

    const nameByUserId = new Map([
      ["aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "Writer A"],
    ]);

    const report = await buildDiscardedTaskWritersReport(prisma, {
      projectFilter: "finance_long_horizon",
      now,
      windowDays: 7,
      minDiscardedCount: 2,
      nameByUserId,
    });

    expect(report.discardedWriters[0]?.displayName).toBe("Writer A");
  });

  it("flags high-revision tasks in any lifecycle status", async () => {
    const now = new Date("2026-06-04T12:00:00.000Z");
    const rows: PromptLibraryMetaRow[] = [
      meta({
        id: "t1",
        extra: {
          created_by: "writer-a",
          task_lifecycle_status: "discarded",
        },
        versionNo: 2,
        sourceCreated: new Date("2026-06-03T10:00:00.000Z"),
      }),
      meta({
        id: "t2",
        extra: {
          created_by: "writer-a",
          task_lifecycle_status: "discarded",
          eval_task_versions: { version_no: 3 },
        },
        sourceCreated: new Date("2026-06-02T10:00:00.000Z"),
      }),
    ];

    const prisma = {
      prompt: {
        findMany: async () =>
          rows.map((row) => ({
            id: row.id,
            projectKey: row.projectKey,
            envKey: row.envKey,
            guidelineId: row.guidelineId,
            extra: row.extra,
            createdAt: row.createdAt,
            analyzedAt: row.analyzedAt,
            score: row.score,
            rationale: row.rationale,
            sourceKey: row.sourceKey,
            sourceId: row.sourceId,
            taskModality: row.taskModality,
            sourceCreated: row.sourceCreated,
            versionNo: row.versionNo,
          })),
      },
    } as never;

    const report = await buildDiscardedTaskWritersReport(prisma, {
      projectFilter: "finance_long_horizon",
      now,
      windowDays: 7,
      minDiscardedCount: 2,
    });

    expect(report.totalHighRevisionTasksInWindow).toBe(1);
    expect(report.highRevisionWriters).toHaveLength(1);
    expect(report.highRevisionWriters[0]?.highRevisionCount).toBe(1);
    expect(
      report.highRevisionWriters[0]?.tasks.find((task) => task.promptId === "t2")?.highRevision,
    ).toBe(true);
    expect(report.discardedWriters[0]?.tasks.find((task) => task.promptId === "t1")?.highRevision).toBe(
      false,
    );
  });

  it("lists high-revision writers separately from discarded writers", async () => {
    const now = new Date("2026-06-04T12:00:00.000Z");
    const rows: PromptLibraryMetaRow[] = [
      meta({
        id: "t1",
        extra: {
          created_by: "writer-a",
          task_lifecycle_status: "discarded",
        },
        sourceCreated: new Date("2026-06-03T10:00:00.000Z"),
      }),
      meta({
        id: "t2",
        extra: {
          created_by: "writer-a",
          task_lifecycle_status: "discarded",
        },
        sourceCreated: new Date("2026-06-02T10:00:00.000Z"),
      }),
      meta({
        id: "t3",
        extra: {
          created_by: "writer-a",
          task_lifecycle_status: "production",
        },
        versionNo: 4,
        sourceCreated: new Date("2026-06-01T10:00:00.000Z"),
      }),
    ];

    const prisma = {
      prompt: {
        findMany: async () =>
          rows.map((row) => ({
            id: row.id,
            projectKey: row.projectKey,
            envKey: row.envKey,
            guidelineId: row.guidelineId,
            extra: row.extra,
            createdAt: row.createdAt,
            analyzedAt: row.analyzedAt,
            score: row.score,
            rationale: row.rationale,
            sourceKey: row.sourceKey,
            sourceId: row.sourceId,
            taskModality: row.taskModality,
            sourceCreated: row.sourceCreated,
            versionNo: row.versionNo,
          })),
      },
    } as never;

    const report = await buildDiscardedTaskWritersReport(prisma, {
      projectFilter: "finance_long_horizon",
      now,
      windowDays: 7,
      minDiscardedCount: 2,
    });

    expect(report.totalHighRevisionTasksInWindow).toBe(1);
    expect(report.discardedWriters).toHaveLength(1);
    expect(report.discardedWriters[0]?.tasks.map((task) => task.promptId)).toEqual(["t1", "t2"]);
    expect(report.highRevisionWriters).toHaveLength(1);
    expect(report.highRevisionWriters[0]?.tasks.map((task) => task.promptId)).toEqual(["t3"]);
    expect(report.highRevisionWriters[0]?.tasks[0]?.lifecycleLabel).toBe("Production");
  });

  it("includes high-revision tasks in development lifecycle", async () => {
    const now = new Date("2026-06-04T12:00:00.000Z");
    const rows: PromptLibraryMetaRow[] = [
      meta({
        id: "t1",
        extra: {
          created_by: "writer-c",
          task_lifecycle_status: "development",
        },
        versionNo: 5,
        sourceCreated: new Date("2026-06-03T10:00:00.000Z"),
      }),
    ];

    const prisma = {
      prompt: {
        findMany: async () =>
          rows.map((row) => ({
            id: row.id,
            projectKey: row.projectKey,
            envKey: row.envKey,
            guidelineId: row.guidelineId,
            extra: row.extra,
            createdAt: row.createdAt,
            analyzedAt: row.analyzedAt,
            score: row.score,
            rationale: row.rationale,
            sourceKey: row.sourceKey,
            sourceId: row.sourceId,
            taskModality: row.taskModality,
            sourceCreated: row.sourceCreated,
            versionNo: row.versionNo,
          })),
      },
    } as never;

    const report = await buildDiscardedTaskWritersReport(prisma, {
      projectFilter: "finance_long_horizon",
      now,
      windowDays: 7,
      minDiscardedCount: 2,
    });

    expect(report.highRevisionWriters).toHaveLength(1);
    expect(report.highRevisionWriters[0]?.tasks[0]?.lifecycleLabel).toBe("Development");
    expect(report.discardedWriters).toHaveLength(0);
  });

  it("includes writers with only high-revision tasks in the high-revision category", async () => {
    const now = new Date("2026-06-04T12:00:00.000Z");
    const rows: PromptLibraryMetaRow[] = [
      meta({
        id: "t1",
        extra: {
          created_by: "writer-b",
          task_lifecycle_status: "production",
        },
        versionNo: 3,
        sourceCreated: new Date("2026-06-03T10:00:00.000Z"),
      }),
    ];

    const prisma = {
      prompt: {
        findMany: async () =>
          rows.map((row) => ({
            id: row.id,
            projectKey: row.projectKey,
            envKey: row.envKey,
            guidelineId: row.guidelineId,
            extra: row.extra,
            createdAt: row.createdAt,
            analyzedAt: row.analyzedAt,
            score: row.score,
            rationale: row.rationale,
            sourceKey: row.sourceKey,
            sourceId: row.sourceId,
            taskModality: row.taskModality,
            sourceCreated: row.sourceCreated,
            versionNo: row.versionNo,
          })),
      },
    } as never;

    const report = await buildDiscardedTaskWritersReport(prisma, {
      projectFilter: "finance_long_horizon",
      now,
      windowDays: 7,
      minDiscardedCount: 2,
    });

    expect(report.discardedWriters).toHaveLength(0);
    expect(report.highRevisionWriters).toHaveLength(1);
    expect(report.highRevisionWriters[0]?.authorKey).toBe("writer-b");
  });

  it("lists writers with at least two discarded tasks in the window", async () => {
    const now = new Date("2026-06-04T12:00:00.000Z");
    const rows: PromptLibraryMetaRow[] = [
      meta({
        id: "t1",
        extra: {
          created_by: "writer-a",
          created_by_name: "Writer A",
          task_lifecycle_status: "discarded",
        },
        sourceCreated: new Date("2026-06-03T10:00:00.000Z"),
      }),
      meta({
        id: "t2",
        extra: {
          created_by: "writer-a",
          created_by_name: "Writer A",
          task_lifecycle_status: "discarded",
        },
        envKey: "fos-hr",
        sourceCreated: new Date("2026-06-02T10:00:00.000Z"),
      }),
      meta({
        id: "t3",
        extra: {
          created_by: "writer-b",
          created_by_name: "Writer B",
          task_lifecycle_status: "discarded",
        },
        sourceCreated: new Date("2026-06-01T10:00:00.000Z"),
      }),
      meta({
        id: "t4",
        extra: {
          created_by: "writer-a",
          created_by_name: "Writer A",
          task_lifecycle_status: "production",
        },
        sourceCreated: new Date("2026-06-03T10:00:00.000Z"),
      }),
      meta({
        id: "t5",
        extra: {
          created_by: "writer-a",
          created_by_name: "Writer A",
          task_lifecycle_status: "discarded",
        },
        projectKey: "other_project",
        sourceCreated: new Date("2026-06-03T10:00:00.000Z"),
      }),
      meta({
        id: "t6",
        extra: {
          created_by: "writer-a",
          created_by_name: "Writer A",
          task_lifecycle_status: "discarded",
        },
        sourceCreated: new Date("2026-05-20T10:00:00.000Z"),
      }),
    ];

    const prisma = {
      prompt: {
        findMany: async () =>
          rows.map((row) => ({
            id: row.id,
            projectKey: row.projectKey,
            envKey: row.envKey,
            guidelineId: row.guidelineId,
            extra: row.extra,
            createdAt: row.createdAt,
            analyzedAt: row.analyzedAt,
            score: row.score,
            rationale: row.rationale,
            sourceKey: row.sourceKey,
            sourceId: row.sourceId,
            taskModality: row.taskModality,
            sourceCreated: row.sourceCreated,
            versionNo: row.versionNo,
          })),
      },
    } as never;

    const report = await buildDiscardedTaskWritersReport(prisma, {
      projectFilter: "finance_long_horizon",
      now,
      windowDays: 7,
      minDiscardedCount: 2,
    });

    expect(report.totalDiscardedTasksInWindow).toBe(3);
    expect(report.discardedWriters).toHaveLength(1);
    expect(report.discardedWriters[0]?.authorKey).toBe("writer-a");
    expect(report.discardedWriters[0]?.discardedCount).toBe(2);
    expect(report.discardedWriters[0]?.tasks.map((t) => t.promptId)).toEqual(["t1", "t2"]);
  });
});
