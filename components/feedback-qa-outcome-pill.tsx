import {
  feedbackQaOutcomeBadgeClass,
  feedbackQaOutcomeLabel,
  type FeedbackQaOutcome,
} from "@/lib/feedback-qa-outcome";

/** Matches CSV `is_positive` and Fleet `is_positive_feedback`. */
export function FeedbackIsPositivePill({
  value,
  qaOutcome,
}: {
  value: boolean | null;
  qaOutcome?: FeedbackQaOutcome;
}) {
  if (value === null) {
    if (!qaOutcome || qaOutcome === "unknown") return null;
    return (
      <span
        className={feedbackQaOutcomeBadgeClass(qaOutcome)}
        title="Inferred from rejection fields; is_positive not set"
      >
        is_positive — · {feedbackQaOutcomeLabel(qaOutcome)}
      </span>
    );
  }

  return (
    <span
      className={
        value
          ? "rounded-full border border-emerald-800/70 bg-emerald-950/50 px-2 py-0.5 text-[11px] font-medium text-emerald-300/95"
          : "rounded-full border border-amber-900/60 bg-amber-950/40 px-2 py-0.5 text-[11px] font-medium text-amber-300/90"
      }
      title="CSV / Fleet is_positive (is_positive_feedback)"
    >
      is_positive {value ? "true" : "false"}
    </span>
  );
}

export function FeedbackQaOutcomePill({ outcome }: { outcome: FeedbackQaOutcome }) {
  return (
    <span className={feedbackQaOutcomeBadgeClass(outcome)} title="QA reviewer verdict on the task iteration">
      {feedbackQaOutcomeLabel(outcome)}
    </span>
  );
}
