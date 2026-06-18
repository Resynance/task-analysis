/** Client-safe helpers: action window 24h after Slack offboarding thread creation. */

import type { OffboardingReviewSlackThreadSnapshot } from "@/lib/offboarding-review-shared";
import type { OffboardingReviewWorkflowStatus } from "@/lib/offboarding-review-workflow-status";
import { isOffboardingReviewArchivedUser } from "@/lib/offboarding-review-workflow-status";

export const OFFBOARDING_ACTION_READY_HOURS_AFTER_THREAD = 24;

const MS_PER_HOUR = 60 * 60 * 1000;

/** Slack `thread_ts` / message `ts` (seconds with optional fraction) → ISO string. */
export function slackThreadTsToIso(threadTs: string | null | undefined): string | null {
  const trimmed = threadTs?.trim();
  if (!trimmed) return null;
  const seconds = Number.parseFloat(trimmed);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return new Date(seconds * 1000).toISOString();
}

export function actionReadyAtFromThreadCreated(
  threadCreatedAtIso: string,
  hoursAfter = OFFBOARDING_ACTION_READY_HOURS_AFTER_THREAD,
): string {
  const startMs = Date.parse(threadCreatedAtIso);
  if (Number.isNaN(startMs)) return new Date().toISOString();
  return new Date(startMs + hoursAfter * MS_PER_HOUR).toISOString();
}

export function threadCreatedAtFromSlackSnapshot(
  slack: Pick<OffboardingReviewSlackThreadSnapshot, "threadTs" | "threadCreatedAtIso">,
): string | null {
  if (slack.threadCreatedAtIso?.trim()) return slack.threadCreatedAtIso.trim();
  return slackThreadTsToIso(slack.threadTs);
}

export function isOffboardingActionReady24h(input: {
  slackThread: OffboardingReviewSlackThreadSnapshot;
  workflowStatus: OffboardingReviewWorkflowStatus;
  nowMs?: number;
}): boolean {
  if (isOffboardingReviewArchivedUser({ workflowStatus: input.workflowStatus })) {
    return false;
  }
  if (input.workflowStatus !== "pending" && input.workflowStatus !== "thread_created") {
    return false;
  }
  if (input.slackThread.status !== "found") return false;

  const createdIso = threadCreatedAtFromSlackSnapshot(input.slackThread);
  if (!createdIso) return false;

  const createdMs = Date.parse(createdIso);
  if (Number.isNaN(createdMs)) return false;

  const nowMs = input.nowMs ?? Date.now();
  const readyMs = createdMs + OFFBOARDING_ACTION_READY_HOURS_AFTER_THREAD * MS_PER_HOUR;
  return nowMs >= readyMs;
}

export function formatOffboardingThreadCreatedLabel(
  threadCreatedAtIso: string | null,
): string | null {
  if (!threadCreatedAtIso?.trim()) return null;
  const parsed = Date.parse(threadCreatedAtIso);
  if (Number.isNaN(parsed)) return null;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(parsed));
}

export function formatOffboardingActionReadyLabel(
  actionReadyAtIso: string | null,
): string | null {
  if (!actionReadyAtIso?.trim()) return null;
  const parsed = Date.parse(actionReadyAtIso);
  if (Number.isNaN(parsed)) return null;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(parsed));
}

export function offboardingActionReadyAtIso(
  slack: Pick<OffboardingReviewSlackThreadSnapshot, "threadTs" | "threadCreatedAtIso">,
): string | null {
  const created = threadCreatedAtFromSlackSnapshot(slack);
  if (!created) return null;
  return actionReadyAtFromThreadCreated(created);
}

/** Pending users with a found Slack thread should move to Thread created. */
export function shouldPromoteOffboardingStatusToThreadCreated(
  workflowStatus: OffboardingReviewWorkflowStatus,
  slackThread: Pick<OffboardingReviewSlackThreadSnapshot, "status">,
): boolean {
  return workflowStatus === "pending" && slackThread.status === "found";
}
