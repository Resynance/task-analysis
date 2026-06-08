import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";
import type { FleetRecentTaskTimelineEntry } from "@/lib/fleet-recent-task-timeline";
import {
  nextVersionAfterTimelineIndex,
  revisionWriterNotesFromVersion,
} from "@/lib/fleet-recent-task-timeline";

export type FeedbackFollowThroughTaskContext = {
  taskKey: string;
  taskLifecycleStatus: string | null;
  projectName: string | null;
  projectKey: string | null;
  envKey: string | null;
  prompt: string | null;
};

export type FeedbackFollowThroughSourceItem = {
  feedbackId: number | string;
  taskKey: string;
  feedbackContent: string | null;
  rejectionReasonLabel: string | null;
  promptQualityRating: string | null;
  attemptedActions: string | null;
  taskFeedbackDetail: string | null;
  generalFeedback: string | null;
  feedbackCreatedAtIso: string | null;
  /** Writer's notes on the revision submitted after this feedback (Fleet UI). */
  revisionWriterNotes: string | null;
  revisionWriterNotesVersionNo: number | null;
  /** @deprecated Use revisionWriterNotes — kept for older saved context files. */
  writerCommentForNextQa?: string | null;
  /** @deprecated Use revisionWriterNotesVersionNo. */
  writerCommentVersionNo?: number | null;
};

export type OffboardingFeedbackFollowThroughReportContext = {
  savedAtIso: string;
  items: FeedbackFollowThroughSourceItem[];
  tasksByKey?: Record<string, FeedbackFollowThroughTaskContext>;
};

function latestPromptFromTimeline(
  timeline: FleetRecentTaskTimelineEntry[],
): string | null {
  for (let index = timeline.length - 1; index >= 0; index--) {
    const entry = timeline[index];
    if (entry?.kind !== "version") continue;
    const prompt = entry.prompt?.trim();
    if (prompt) return prompt;
  }
  return null;
}

export function buildFeedbackFollowThroughTaskContext(
  task: FleetRecentTaskSummary,
): FeedbackFollowThroughTaskContext {
  return {
    taskKey: task.key ?? task.id,
    taskLifecycleStatus: task.taskLifecycleStatus,
    projectName: task.projectName,
    projectKey: task.projectKey,
    envKey: task.envKey,
    prompt: latestPromptFromTimeline(task.timeline),
  };
}

export function buildFeedbackFollowThroughReportContext(
  tasks: FleetRecentTaskSummary[],
): OffboardingFeedbackFollowThroughReportContext {
  const items: FeedbackFollowThroughSourceItem[] = [];
  const tasksByKey: Record<string, FeedbackFollowThroughTaskContext> = {};

  for (const task of tasks) {
    const taskContext = buildFeedbackFollowThroughTaskContext(task);
    tasksByKey[taskContext.taskKey] = taskContext;
    if (task.id.trim() && task.id !== taskContext.taskKey) {
      tasksByKey[task.id] = taskContext;
    }

    const taskKey = task.key ?? task.id;
    for (let index = 0; index < task.timeline.length; index++) {
      const entry = task.timeline[index];
      if (entry.kind !== "feedback" || entry.isPositive) continue;

      const nextVersion = nextVersionAfterTimelineIndex(task.timeline, index);
      items.push({
        feedbackId: entry.id,
        taskKey,
        feedbackContent: entry.feedbackContent,
        rejectionReasonLabel: entry.rejectionReasonLabel,
        promptQualityRating: entry.promptQualityRating,
        attemptedActions: entry.attemptedActions,
        taskFeedbackDetail: entry.taskFeedbackDetail,
        generalFeedback: entry.generalFeedback,
        feedbackCreatedAtIso: entry.createdAt,
        revisionWriterNotes: nextVersion
          ? revisionWriterNotesFromVersion(nextVersion)
          : null,
        revisionWriterNotesVersionNo: nextVersion?.versionNo ?? null,
      });
    }
  }

  return {
    savedAtIso: new Date().toISOString(),
    items,
    tasksByKey,
  };
}

export function feedbackFollowThroughTasksByKey(
  context: OffboardingFeedbackFollowThroughReportContext | null | undefined,
): Map<string, FeedbackFollowThroughTaskContext> {
  const map = new Map<string, FeedbackFollowThroughTaskContext>();
  if (!context?.tasksByKey) return map;
  for (const [key, task] of Object.entries(context.tasksByKey)) {
    map.set(key, task);
  }
  return map;
}

export function feedbackFollowThroughSourceItemsById(
  context: OffboardingFeedbackFollowThroughReportContext | null | undefined,
): Map<string, FeedbackFollowThroughSourceItem> {
  const map = new Map<string, FeedbackFollowThroughSourceItem>();
  if (!context) return map;
  for (const item of context.items) {
    map.set(String(item.feedbackId), item);
  }
  return map;
}
