import type { NewUsersFeedbackItem } from "@/lib/new-users-feedback-report-types";

const MIN_REVIEWER_FEEDBACK_FOR_HIGHLIGHT = 3;
const MAX_HIGHLIGHT_REVIEWERS = 5;
/** Exemplary must clearly outweigh focus signal. */
const EXEMPLAR_SCORE_MARGIN = 0.05;
const COACHING_FOCUS_MIN = 0.2;

export type NewUsersFeedbackReviewerRow = {
  reviewerLabel: string;
  reviewerKey: string;
  feedbackCount: number;
  approved: number;
  rejected: number;
  unknown: number;
  classifiedCount: number;
  rejectionRatePercent: number | null;
  writersReviewed: number;
  top10Count: number;
  bottom10Count: number;
  avgFeedbackChars: number;
  /** Higher = stronger signal for coaching emphasis (heuristic). */
  focusScore: number;
  /** Higher = stronger signal as feedback exemplar (heuristic). */
  exemplaryScore: number;
};

export type NewUsersFeedbackReviewerStats = {
  reviewers: NewUsersFeedbackReviewerRow[];
  suggestedForCoaching: NewUsersFeedbackReviewerRow[];
  suggestedExemplary: NewUsersFeedbackReviewerRow[];
};

function reviewerKey(label: string): string {
  return label.trim().toLowerCase() || "unknown";
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1]! + sorted[mid]!) / 2
    : sorted[mid]!;
}

function roundPercent(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

function computeFocusScore(input: {
  rejectionRatePercent: number | null;
  unknownShare: number;
  avgFeedbackChars: number;
  medianChars: number;
  bottom10Count: number;
  feedbackCount: number;
}): number {
  const rejection =
    input.rejectionRatePercent != null ? input.rejectionRatePercent / 100 : 0.35;
  const shortPenalty =
    input.medianChars > 0 && input.avgFeedbackChars < input.medianChars * 0.65
      ? 0.2
      : 0;
  const bottom10Share = input.bottom10Count / Math.max(1, input.feedbackCount);
  return (
    rejection * 0.45 +
    input.unknownShare * 0.25 +
    shortPenalty +
    bottom10Share * 0.15
  );
}

function computeExemplaryScore(input: {
  rejectionRatePercent: number | null;
  approvalShare: number;
  avgFeedbackChars: number;
  medianChars: number;
  top10Count: number;
  feedbackCount: number;
}): number {
  const approval = input.approvalShare;
  const rejection =
    input.rejectionRatePercent != null
      ? 1 - input.rejectionRatePercent / 100
      : 0.5;
  const lengthBonus =
    input.medianChars > 0 && input.avgFeedbackChars >= input.medianChars
      ? 0.15
      : 0;
  const top10Share = input.top10Count / Math.max(1, input.feedbackCount);
  return approval * 0.4 + rejection * 0.25 + lengthBonus + top10Share * 0.2;
}

export function buildNewUsersFeedbackReviewerStats(
  items: NewUsersFeedbackItem[],
): NewUsersFeedbackReviewerStats {
  const byReviewer = new Map<
    string,
    {
      label: string;
      items: NewUsersFeedbackItem[];
    }
  >();

  for (const item of items) {
    const key = reviewerKey(item.reviewerLabel);
    const existing = byReviewer.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      byReviewer.set(key, { label: item.reviewerLabel, items: [item] });
    }
  }

  const charLengths = items.map((i) => i.feedbackBody.trim().length);
  const medianChars = median(charLengths);

  const reviewers: NewUsersFeedbackReviewerRow[] = [...byReviewer.values()].map(
    ({ label, items: reviewerItems }) => {
      let approved = 0;
      let rejected = 0;
      let unknown = 0;
      let top10Count = 0;
      let bottom10Count = 0;
      let charTotal = 0;
      const writers = new Set<string>();

      for (const item of reviewerItems) {
        writers.add(item.writerEmail.toLowerCase());
        charTotal += item.feedbackBody.trim().length;
        if (item.qaOutcome === "approved") approved += 1;
        else if (item.qaOutcome === "rejected") rejected += 1;
        else unknown += 1;
        if (item.promptQualityRating === "top_10") top10Count += 1;
        if (item.promptQualityRating === "bottom_10") bottom10Count += 1;
      }

      const feedbackCount = reviewerItems.length;
      const classifiedCount = approved + rejected;
      const rejectionRatePercent = roundPercent(rejected, classifiedCount);
      const avgFeedbackChars = Math.round(charTotal / feedbackCount);
      const unknownShare = unknown / feedbackCount;
      const approvalShare = approved / feedbackCount;

      const focusScore = computeFocusScore({
        rejectionRatePercent,
        unknownShare,
        avgFeedbackChars,
        medianChars,
        bottom10Count,
        feedbackCount,
      });
      const exemplaryScore = computeExemplaryScore({
        rejectionRatePercent,
        approvalShare,
        avgFeedbackChars,
        medianChars,
        top10Count,
        feedbackCount,
      });

      return {
        reviewerLabel: label,
        reviewerKey: reviewerKey(label),
        feedbackCount,
        approved,
        rejected,
        unknown,
        classifiedCount,
        rejectionRatePercent,
        writersReviewed: writers.size,
        top10Count,
        bottom10Count,
        avgFeedbackChars,
        focusScore,
        exemplaryScore,
      };
    },
  );

  reviewers.sort(
    (a, b) => b.feedbackCount - a.feedbackCount || a.reviewerLabel.localeCompare(b.reviewerLabel),
  );

  const eligible = reviewers.filter(
    (r) => r.feedbackCount >= MIN_REVIEWER_FEEDBACK_FOR_HIGHLIGHT,
  );

  const suggestedExemplary = [...eligible]
    .filter((r) => r.exemplaryScore > r.focusScore + EXEMPLAR_SCORE_MARGIN)
    .sort((a, b) => b.exemplaryScore - a.exemplaryScore || b.feedbackCount - a.feedbackCount)
    .slice(0, MAX_HIGHLIGHT_REVIEWERS);

  const exemplaryKeys = new Set(suggestedExemplary.map((r) => r.reviewerKey));

  const suggestedForCoaching = [...eligible]
    .filter(
      (r) =>
        !exemplaryKeys.has(r.reviewerKey) && r.focusScore >= COACHING_FOCUS_MIN,
    )
    .sort((a, b) => b.focusScore - a.focusScore || b.feedbackCount - a.feedbackCount)
    .slice(0, MAX_HIGHLIGHT_REVIEWERS);

  return { reviewers, suggestedForCoaching, suggestedExemplary };
}

export function formatReviewerStatsForCoachingPrompt(
  stats: NewUsersFeedbackReviewerStats,
): string {
  if (stats.reviewers.length === 0) {
    return "(No reviewers in scope.)";
  }

  const lines = stats.reviewers.map((r) => {
    const rejection =
      r.rejectionRatePercent != null ? `${r.rejectionRatePercent}%` : "—";
    return [
      `- reviewer_label: ${r.reviewerLabel}`,
      `  feedback_count: ${r.feedbackCount}`,
      `  outcomes: approved ${r.approved}, rejected ${r.rejected}, unknown ${r.unknown}`,
      `  rejection_rate (classified): ${rejection}`,
      `  writers_reviewed: ${r.writersReviewed}`,
      `  prompt_quality: top_10 ${r.top10Count}, bottom_10 ${r.bottom10Count}`,
      `  avg_feedback_chars: ${r.avgFeedbackChars}`,
    ].join("\n");
  });

  const coachingHint =
    stats.suggestedForCoaching.length > 0
      ? `\nData-driven coaching candidates (heuristic): ${stats.suggestedForCoaching.map((r) => r.reviewerLabel).join(", ")}`
      : "";
  const exemplaryHint =
    stats.suggestedExemplary.length > 0
      ? `\nData-driven exemplary candidates (heuristic): ${stats.suggestedExemplary.map((r) => r.reviewerLabel).join(", ")}`
      : "";

  return [`Reviewer roster (${stats.reviewers.length}):`, ...lines].join("\n") + coachingHint + exemplaryHint;
}
