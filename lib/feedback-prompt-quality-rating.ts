/**
 * Fleet reviewer prompt percentile from ingested feedback CSV (`prompt_quality_rating` in `extra`).
 * See `import-feedback-csv.ts`.
 */

export type FeedbackPromptQualityRating = "top_10" | "bottom_10";

export function rawPromptQualityRating(extra: unknown): string | null {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return null;
  const raw = (extra as Record<string, unknown>).prompt_quality_rating;
  const s = typeof raw === "string" ? raw.trim() : "";
  return s || null;
}

export function parseFeedbackPromptQualityRating(
  extra: unknown,
): FeedbackPromptQualityRating | null {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return null;
  const s = rawPromptQualityRating(extra)?.toLowerCase() ?? "";
  if (!s) return null;
  if (s === "top_10" || s === "top10") return "top_10";
  if (s === "bottom_10" || s === "bottom10") return "bottom_10";
  return null;
}

export function promptQualityRatingLabel(
  rating: FeedbackPromptQualityRating,
): string {
  return rating === "top_10" ? "Top 10%" : "Bottom 10%";
}

/** Human-readable label for any stored quality rating (known tiers or raw Fleet value). */
export function promptQualityRatingDisplayLabel(extra: unknown): string | null {
  const parsed = parseFeedbackPromptQualityRating(extra);
  if (parsed) return promptQualityRatingLabel(parsed);
  return rawPromptQualityRating(extra);
}

export function promptQualityRatingBadgeClass(
  rating: FeedbackPromptQualityRating,
): string {
  return rating === "top_10"
    ? "rounded-full border border-emerald-800/70 bg-emerald-950/50 px-2 py-0.5 text-[11px] font-medium text-emerald-300/95"
    : "rounded-full border border-rose-900/60 bg-rose-950/40 px-2 py-0.5 text-[11px] font-medium text-rose-300/90";
}

export function promptQualityRatingOtherBadgeClass(): string {
  return "rounded-full border border-sky-900/60 bg-sky-950/40 px-2 py-0.5 text-[11px] font-medium text-sky-300/90";
}

export function promptQualityRatingExportLabel(
  extra: unknown,
): string {
  return promptQualityRatingDisplayLabel(extra) ?? "";
}
