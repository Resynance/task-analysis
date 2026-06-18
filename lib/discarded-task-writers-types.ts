import type { ProjectFilter } from "@/lib/task-project";

export const DISCARDED_TASK_WRITERS_DEFAULT_WINDOW_DAYS = 7;
export const DISCARDED_TASK_WRITERS_FETCH_WINDOW_DAYS = 14;
export const DISCARDED_TASK_WRITERS_DEFAULT_MIN_COUNT = 2;
export const DISCARDED_TASK_HIGH_REVISION_THRESHOLD = 2;

export type DiscardedTaskSample = {
  promptId: string;
  sourceKey: string | null;
  envKey: string | null;
  envLabel: string;
  lifecycleLabel: string;
  createdAtIso: string;
  sourceCreatedIso: string | null;
  revisionCount: number | null;
  highRevision: boolean;
};

export type DiscardedTaskWriterRow = {
  authorKey: string;
  displayName: string;
  email: string | null;
  discardedCount: number;
  tasks: DiscardedTaskSample[];
};

export type HighRevisionTaskWriterRow = {
  authorKey: string;
  displayName: string;
  email: string | null;
  highRevisionCount: number;
  tasks: DiscardedTaskSample[];
};

export type DiscardedTaskWritersProjectAuthor = {
  userId: string;
  displayName: string;
  email: string | null;
};

export type DiscardedTaskWritersReport = {
  projectFilter: ProjectFilter;
  projectLabel: string;
  windowDays: number;
  windowStartIso: string;
  windowEndIso: string;
  minDiscardedCount: number;
  generatedAtIso: string;
  totalDiscardedTasksInWindow: number;
  totalHighRevisionTasksInWindow: number;
  discardedWritersMatchingThreshold: number;
  highRevisionWritersCount: number;
  discardedWriters: DiscardedTaskWriterRow[];
  highRevisionWriters: HighRevisionTaskWriterRow[];
};

type LegacyDiscardedTaskSample = DiscardedTaskSample & {
  lowRevision?: boolean;
};

type LegacyHighRevisionTaskWriterRow = {
  authorKey: string;
  displayName: string;
  email: string | null;
  highRevisionCount?: number;
  lowRevisionCount?: number;
  tasks: LegacyDiscardedTaskSample[];
};

type LegacyDiscardedTaskWriterRow = DiscardedTaskWriterRow & {
  lowRevisionCount?: number;
};

type LegacyDiscardedTaskWritersReport = Partial<DiscardedTaskWritersReport> & {
  writers?: LegacyDiscardedTaskWriterRow[];
  writersMatchingThreshold?: number;
  lowRevisionWriters?: LegacyHighRevisionTaskWriterRow[];
  totalLowRevisionTasksInWindow?: number;
  lowRevisionWritersCount?: number;
};

function taskMatchesHighRevision(task: LegacyDiscardedTaskSample): boolean {
  if (task.highRevision != null) return task.highRevision;
  return task.revisionCount != null && task.revisionCount > DISCARDED_TASK_HIGH_REVISION_THRESHOLD;
}

/** Coerces partial or legacy report payloads into the current two-category shape. */
export function normalizeDiscardedTaskWritersReport(
  report: LegacyDiscardedTaskWritersReport,
): DiscardedTaskWritersReport {
  const discardedWriters =
    report.discardedWriters ??
    (report.writers ?? []).map((writer) => ({
      authorKey: writer.authorKey,
      displayName: writer.displayName,
      email: writer.email,
      discardedCount: writer.discardedCount,
      tasks: writer.tasks.map((task) => ({
        ...task,
        highRevision: taskMatchesHighRevision(task),
      })),
    }));

  const legacyHighRevisionWriters =
    report.highRevisionWriters ?? report.lowRevisionWriters;

  const highRevisionWriters =
    legacyHighRevisionWriters ??
    (report.writers ?? [])
      .map((writer) => {
        const tasks = writer.tasks
          .filter((task) => taskMatchesHighRevision(task))
          .map((task) => ({
            ...task,
            highRevision: true,
          }));
        if (tasks.length === 0) return null;
        return {
          authorKey: writer.authorKey,
          displayName: writer.displayName,
          email: writer.email,
          highRevisionCount:
            writer.highRevisionCount ?? writer.lowRevisionCount ?? tasks.length,
          tasks,
        };
      })
      .filter((writer): writer is HighRevisionTaskWriterRow => writer != null);

  return {
    projectFilter: report.projectFilter ?? "all",
    projectLabel: report.projectLabel ?? "",
    windowDays: report.windowDays ?? DISCARDED_TASK_WRITERS_DEFAULT_WINDOW_DAYS,
    windowStartIso: report.windowStartIso ?? new Date(0).toISOString(),
    windowEndIso: report.windowEndIso ?? new Date(0).toISOString(),
    minDiscardedCount:
      report.minDiscardedCount ?? DISCARDED_TASK_WRITERS_DEFAULT_MIN_COUNT,
    generatedAtIso: report.generatedAtIso ?? new Date().toISOString(),
    totalDiscardedTasksInWindow: report.totalDiscardedTasksInWindow ?? 0,
    totalHighRevisionTasksInWindow:
      report.totalHighRevisionTasksInWindow ?? report.totalLowRevisionTasksInWindow ?? 0,
    discardedWritersMatchingThreshold:
      report.discardedWritersMatchingThreshold ??
      report.writersMatchingThreshold ??
      discardedWriters.length,
    highRevisionWritersCount:
      report.highRevisionWritersCount ?? report.lowRevisionWritersCount ?? highRevisionWriters.length,
    discardedWriters,
    highRevisionWriters: highRevisionWriters.map((writer) => ({
      ...writer,
      tasks: writer.tasks.map((task) => ({
        ...task,
        highRevision: taskMatchesHighRevision(task),
      })),
    })),
  };
}
