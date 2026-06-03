import { getFeedbackRejectionReasonLabel, isRejectedFeedbackExtra } from "@/lib/feedback-rejection-reason";
import {
  feedbackReviewerMatchesMentee,
  type PodMenteeActivityBundle,
} from "@/lib/mentorship-metrics";

const MS_30_DAYS = 30 * 86400000;
const NO_REASON_LABEL = "(no rejection reason recorded)";

export type PodRejectionReasonRow = {
  reason: string;
  count: number;
};

export type PodRejectionReasonBreakdown = {
  /** e.g. "All time" or "Last 30 days" */
  windowLabel: string;
  /** Rejected QA feedback records created by pod mentees in this window. */
  rejectedFeedbackCount: number;
  /** Rejected rows with a reason label or text. */
  withReasonCount: number;
  /** Rejected rows missing reason fields. */
  withoutReasonCount: number;
  /** Raw compound labels (e.g. "A, B") counted as-is. */
  reasons: PodRejectionReasonRow[];
  /** Compound labels split on comma/semicolon — each atomic reason tallied once per feedback row. */
  groupedReasons: PodRejectionReasonRow[];
};

/**
 * Split a compound rejection reason label into atomic reasons.
 *
 * Labels in the source CSV are often comma-separated like
 * "Prompt is unclear or ambiguous, Task cannot be completed as described".
 * We split on `, ` when the token that follows starts with a capital letter
 * (avoids splitting mid-phrase like "Doesn't follow user story/scenario").
 * Semicolons are always treated as delimiters.
 */
export function splitCompoundReasonLabel(label: string): string[] {
  const parts: string[] = [];
  for (const chunk of label.split(/;\s*/)) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    const subParts = trimmed.split(/,\s+(?=[A-Z])/);
    for (const s of subParts) {
      const t = s.trim();
      if (t) parts.push(t);
    }
  }
  return parts.length > 0 ? parts : [label];
}

function isOnOrAfterSince(
  sourceCreated: Date | null,
  createdAt: Date,
  since?: Date,
): boolean {
  if (!since) return true;
  const t = sourceCreated ?? createdAt;
  return t >= since;
}

export function computePodRejectionReasonBreakdown(
  bundle: PodMenteeActivityBundle,
  options?: { since?: Date; windowLabel?: string },
): PodRejectionReasonBreakdown {
  const { feedbackRows } = bundle;
  const since = options?.since;
  const windowLabel =
    options?.windowLabel ?? (since ? "Last 30 days" : "All time");

  const counts = new Map<string, number>();
  const groupedCounts = new Map<string, number>();
  let rejectedFeedbackCount = 0;
  let withReasonCount = 0;
  let withoutReasonCount = 0;

  for (const r of feedbackRows) {
    if (!isOnOrAfterSince(r.sourceCreated, r.createdAt, since)) continue;
    if (!isRejectedFeedbackExtra(r.extra)) continue;

    if (
      !bundle.menteeMatchers.some((m) => feedbackReviewerMatchesMentee(r, m))
    ) {
      continue;
    }

    rejectedFeedbackCount += 1;
    const label = getFeedbackRejectionReasonLabel(r.extra);
    if (label) {
      withReasonCount += 1;
      counts.set(label, (counts.get(label) ?? 0) + 1);
      for (const atom of splitCompoundReasonLabel(label)) {
        groupedCounts.set(atom, (groupedCounts.get(atom) ?? 0) + 1);
      }
    } else {
      withoutReasonCount += 1;
      counts.set(NO_REASON_LABEL, (counts.get(NO_REASON_LABEL) ?? 0) + 1);
      groupedCounts.set(NO_REASON_LABEL, (groupedCounts.get(NO_REASON_LABEL) ?? 0) + 1);
    }
  }

  const reasons: PodRejectionReasonRow[] = [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));

  const groupedReasons: PodRejectionReasonRow[] = [...groupedCounts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));

  return {
    windowLabel,
    rejectedFeedbackCount,
    withReasonCount,
    withoutReasonCount,
    reasons,
    groupedReasons,
  };
}

export function computePodRejectionReasonBreakdowns(
  bundle: PodMenteeActivityBundle,
): { allTime: PodRejectionReasonBreakdown; last30Days: PodRejectionReasonBreakdown } {
  const now = new Date();
  const since30 = new Date(now.getTime() - MS_30_DAYS);
  return {
    allTime: computePodRejectionReasonBreakdown(bundle, { windowLabel: "All time" }),
    last30Days: computePodRejectionReasonBreakdown(bundle, {
      since: since30,
      windowLabel: "Last 30 days",
    }),
  };
}

export function formatPodRejectionReasonBreakdownBlock(
  breakdown: PodRejectionReasonBreakdown,
): string[] {
  const lines = [
    `### Iteration rejection reasons (${breakdown.windowLabel})`,
    `Reviews where mentees rejected the iteration (with feedback): ${breakdown.rejectedFeedbackCount}` +
      (breakdown.withoutReasonCount > 0
        ? ` (${breakdown.withoutReasonCount} without a recorded reason label)`
        : ""),
  ];
  const displayRows = breakdown.groupedReasons.length > 0 ? breakdown.groupedReasons : breakdown.reasons;
  if (displayRows.length === 0) {
    lines.push("No iteration rejections from mentee QA reviews in this window.");
    return lines;
  }
  for (const row of displayRows) {
    lines.push(`- ${row.reason}: ${row.count}`);
  }
  return lines;
}
