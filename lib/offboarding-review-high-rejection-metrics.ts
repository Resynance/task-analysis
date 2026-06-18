import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";
import type { FleetRecentTaskTimelineEntry } from "@/lib/fleet-recent-task-timeline";
import type { FleetTaskFeedbackItem } from "@/lib/fleet-recent-task-timeline";
import { rejectionContextWithoutStructuredReason } from "@/lib/offboarding-review-high-rejection-feedback-context";
import type {
  HighRejectionMetrics,
  HighRejectionTaskMetrics,
  HighRejectionUnlabeledRejection,
} from "@/lib/offboarding-review-high-rejection-types";

const UNLABELED_REASON_BUCKET = "(No structured reason)";

function classifiedRejectionPercent(
  approved: number,
  rejected: number,
): number | null {
  const classified = approved + rejected;
  if (classified === 0) return null;
  return Math.round((rejected / classified) * 1000) / 10;
}

function isHumanQaFeedback(entry: FleetRecentTaskTimelineEntry): entry is FleetTaskFeedbackItem {
  return entry.kind === "feedback" && !entry.isSystem;
}

export function computeHighRejectionMetricsFromTasks(
  tasks: FleetRecentTaskSummary[],
): HighRejectionMetrics {
  const reasonCounts = new Map<string, number>();
  const perTask: HighRejectionTaskMetrics[] = [];
  const unlabeledRejections: HighRejectionUnlabeledRejection[] = [];
  let totalApproved = 0;
  let totalRejected = 0;
  let tasksWithRejectionCount = 0;
  let unlabeledRejectionCount = 0;

  for (const task of tasks) {
    let approved = 0;
    let rejected = 0;
    const reasons: string[] = [];
    const contextNotes: string[] = [];

    for (const entry of task.timeline) {
      if (!isHumanQaFeedback(entry)) continue;
      if (entry.isPositive) {
        approved += 1;
        continue;
      }

      rejected += 1;
      const reason = entry.rejectionReasonLabel?.trim();
      if (reason) {
        reasons.push(reason);
        reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
        continue;
      }

      unlabeledRejectionCount += 1;
      reasonCounts.set(
        UNLABELED_REASON_BUCKET,
        (reasonCounts.get(UNLABELED_REASON_BUCKET) ?? 0) + 1,
      );

      const context = rejectionContextWithoutStructuredReason(entry);
      contextNotes.push(context.displaySummary);
      unlabeledRejections.push({
        taskKey: task.key ?? task.id,
        taskId: task.id,
        feedbackId: entry.id,
        createdAtIso: entry.createdAt,
        promptQualityRating: context.promptQualityRating,
        feedbackExcerpt: context.feedbackExcerpt,
        displaySummary: context.displaySummary,
      });
    }

    totalApproved += approved;
    totalRejected += rejected;
    if (rejected > 0) tasksWithRejectionCount += 1;

    perTask.push({
      taskKey: task.key ?? task.id,
      taskId: task.id,
      approvedCount: approved,
      rejectedCount: rejected,
      rejectionRatePercent: classifiedRejectionPercent(approved, rejected),
      rejectionReasons: [...new Set(reasons)],
      rejectionContextNotes: [...new Set(contextNotes)],
      lifecycleStatus: task.taskLifecycleStatus,
      projectName: task.projectName,
      envKey: task.envKey,
    });
  }

  const rejectionReasonBreakdown = [...reasonCounts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));

  return {
    taskCount: tasks.length,
    classifiedFeedbackCount: totalApproved + totalRejected,
    approvedCount: totalApproved,
    rejectedCount: totalRejected,
    rejectionRatePercent: classifiedRejectionPercent(totalApproved, totalRejected),
    tasksWithRejectionCount,
    rejectionReasonBreakdown,
    unlabeledRejectionCount,
    unlabeledRejections,
    tasks: perTask,
  };
}
