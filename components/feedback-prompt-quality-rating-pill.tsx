import type { FeedbackPromptQualityRating } from "@/lib/feedback-prompt-quality-rating";
import {
  promptQualityRatingBadgeClass,
  promptQualityRatingLabel,
} from "@/lib/feedback-prompt-quality-rating";

export function FeedbackPromptQualityRatingPill(props: {
  rating: FeedbackPromptQualityRating;
}) {
  return (
    <span
      className={promptQualityRatingBadgeClass(props.rating)}
      title="Fleet reviewer prompt quality rating (percentile bucket)"
    >
      {promptQualityRatingLabel(props.rating)}
    </span>
  );
}
