import { getFeedbackQaOutcome } from "@/lib/feedback-qa-outcome";

/** Display label for a rejected QA feedback row (`rejection_reason_label` preferred). */
export function getFeedbackRejectionReasonLabel(extra: unknown): string | null {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) {
    return null;
  }
  const o = extra as Record<string, unknown>;
  const label =
    typeof o.rejection_reason_label === "string"
      ? o.rejection_reason_label.trim()
      : "";
  if (label) return label;
  const reason =
    typeof o.rejection_reason === "string" ? o.rejection_reason.trim() : "";
  return reason || null;
}

export function isRejectedFeedbackExtra(extra: unknown): boolean {
  return getFeedbackQaOutcome(extra) === "rejected";
}
