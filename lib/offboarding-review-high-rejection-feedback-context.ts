import type { FleetTaskFeedbackItem } from "@/lib/fleet-recent-task-timeline";

export const HIGH_REJECTION_FEEDBACK_EXCERPT_MAX = 160;

export function feedbackExcerpt(
  text: string | null | undefined,
  maxLen = HIGH_REJECTION_FEEDBACK_EXCERPT_MAX,
): string | null {
  const normalized = text?.replace(/\s+/g, " ").trim();
  if (!normalized) return null;
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1)}…`;
}

/** Best-effort text when Fleet did not record rejection_reason_label. */
export function rejectionContextWithoutStructuredReason(
  entry: Pick<
    FleetTaskFeedbackItem,
    | "feedbackContent"
    | "promptQualityRating"
    | "taskFeedbackDetail"
    | "generalFeedback"
    | "attemptedActions"
  >,
): {
  promptQualityRating: string | null;
  feedbackExcerpt: string | null;
  displaySummary: string;
} {
  const promptQualityRating = entry.promptQualityRating?.trim() || null;
  const feedbackExcerptValue =
    feedbackExcerpt(entry.taskFeedbackDetail) ??
    feedbackExcerpt(entry.generalFeedback) ??
    feedbackExcerpt(entry.feedbackContent) ??
    feedbackExcerpt(entry.attemptedActions);

  const parts: string[] = [];
  if (promptQualityRating) parts.push(`Quality rating: ${promptQualityRating}`);
  if (feedbackExcerptValue) parts.push(feedbackExcerptValue);

  return {
    promptQualityRating,
    feedbackExcerpt: feedbackExcerptValue,
    displaySummary:
      parts.length > 0
        ? parts.join(" · ")
        : "Revision requested (no structured reason or feedback text recorded)",
  };
}
