import type { FeedbackWriterHelpful } from "@/lib/feedback-writer-helpful";
import {
  feedbackWriterHelpfulBadgeClass,
  feedbackWriterHelpfulLabel,
} from "@/lib/feedback-writer-helpful";

export function FeedbackWriterHelpfulPill({
  rating,
}: {
  rating: FeedbackWriterHelpful;
}) {
  return (
    <span
      className={feedbackWriterHelpfulBadgeClass(rating)}
      title="Task writer rated this QA feedback helpful or not helpful"
    >
      {feedbackWriterHelpfulLabel(rating)}
    </span>
  );
}
