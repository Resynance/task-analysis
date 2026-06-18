import type { FeedbackPromptQualityRating } from "@/lib/feedback-prompt-quality-rating";
import {
  promptQualityRatingBadgeClass,
  promptQualityRatingLabel,
  promptQualityRatingOtherBadgeClass,
} from "@/lib/feedback-prompt-quality-rating";

export function FeedbackPromptQualityRatingPill(props: {
  rating: FeedbackPromptQualityRating | null;
  displayLabel?: string | null;
}) {
  if (props.rating) {
    return (
      <span
        className={promptQualityRatingBadgeClass(props.rating)}
        title="Fleet reviewer prompt quality rating (percentile bucket)"
      >
        {promptQualityRatingLabel(props.rating)}
      </span>
    );
  }

  const label = props.displayLabel?.trim();
  if (!label) return null;

  return (
    <span
      className={promptQualityRatingOtherBadgeClass()}
      title="Fleet reviewer prompt quality rating"
    >
      {label}
    </span>
  );
}
