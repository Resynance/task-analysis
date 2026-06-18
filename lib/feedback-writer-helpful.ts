/**
 * Task-writer helpful / not-helpful rating on QA feedback (separate from QA iteration
 * verdict `is_positive` and Fleet percentile `prompt_quality_rating`).
 *
 * Stored in `Feedback.extra` as `is_helpful` when present in CSV / Fleet ingest.
 */

export type FeedbackWriterHelpful = "helpful" | "not_helpful";

export type FeedbackWriterHelpfulFilter =
  | "all"
  | "helpful"
  | "not_helpful"
  | "rated"
  | "unrated";

const WRITER_HELPFUL_EXTRA_KEYS = [
  "is_helpful",
  "writer_found_feedback_helpful",
  "found_feedback_helpful",
  "feedback_helpful",
] as const;

const WRITER_HELPFUL_FEEDBACK_DATA_KEYS = [
  "is_helpful",
  "writer_found_feedback_helpful",
  "found_feedback_helpful",
  "feedback_helpful",
] as const;

function toBool(raw: unknown): boolean | null {
  if (raw === true || raw === "true") return true;
  if (raw === false || raw === "false") return false;
  if (typeof raw === "string") {
    const s = raw.trim().toLowerCase();
    if (s === "helpful" || s === "yes" || s === "y" || s === "1") return true;
    if (s === "not_helpful" || s === "not helpful" || s === "unhelpful" || s === "no" || s === "n" || s === "0") {
      return false;
    }
  }
  return null;
}

function readBoolFromRecord(
  record: Record<string, unknown>,
  keys: readonly string[],
): boolean | null {
  for (const key of keys) {
    const parsed = toBool(record[key]);
    if (parsed != null) return parsed;
  }
  return null;
}

export function getFeedbackWriterHelpful(extra: unknown): FeedbackWriterHelpful | null {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return null;
  const record = extra as Record<string, unknown>;

  const topLevel = readBoolFromRecord(record, WRITER_HELPFUL_EXTRA_KEYS);
  if (topLevel != null) return topLevel ? "helpful" : "not_helpful";

  const feedbackData = record.feedback_data ?? record.feedbackData;
  if (feedbackData && typeof feedbackData === "object" && !Array.isArray(feedbackData)) {
    const nested = readBoolFromRecord(
      feedbackData as Record<string, unknown>,
      WRITER_HELPFUL_FEEDBACK_DATA_KEYS,
    );
    if (nested != null) return nested ? "helpful" : "not_helpful";
  }

  return null;
}

export function parseFeedbackWriterHelpfulFilter(
  sp: Record<string, string | string[] | undefined>,
): FeedbackWriterHelpfulFilter {
  const raw = typeof sp.helpful === "string" ? sp.helpful.trim() : "";
  if (
    raw === "helpful" ||
    raw === "not_helpful" ||
    raw === "rated" ||
    raw === "unrated"
  ) {
    return raw;
  }
  return "all";
}

export function matchesFeedbackWriterHelpfulFilter(
  rating: FeedbackWriterHelpful | null,
  filter: FeedbackWriterHelpfulFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "helpful") return rating === "helpful";
  if (filter === "not_helpful") return rating === "not_helpful";
  if (filter === "rated") return rating != null;
  return rating == null;
}

export function feedbackWriterHelpfulLabel(rating: FeedbackWriterHelpful): string {
  return rating === "helpful" ? "Helpful" : "Not helpful";
}

export function feedbackWriterHelpfulBadgeClass(rating: FeedbackWriterHelpful): string {
  return rating === "helpful"
    ? "rounded-full border border-teal-800/70 bg-teal-950/50 px-2 py-0.5 text-[11px] font-medium text-teal-300/95"
    : "rounded-full border border-orange-900/60 bg-orange-950/40 px-2 py-0.5 text-[11px] font-medium text-orange-300/90";
}

export function feedbackWriterHelpfulExportLabel(
  rating: FeedbackWriterHelpful | null,
): string {
  return rating ? feedbackWriterHelpfulLabel(rating) : "";
}

export function writerHelpfulFromFeedbackData(feedbackData: unknown): boolean | null {
  if (!feedbackData || typeof feedbackData !== "object" || Array.isArray(feedbackData)) {
    return null;
  }
  return readBoolFromRecord(
    feedbackData as Record<string, unknown>,
    WRITER_HELPFUL_FEEDBACK_DATA_KEYS,
  );
}
