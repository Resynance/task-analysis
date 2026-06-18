/**
 * QA reviewer iteration verdict from ingested feedback (`is_positive`, rejection fields).
 * This is whether the QA reviewer approved the task iteration or requested revision —
 * not the task writer's helpful / not-helpful rating. See `feedback-writer-helpful.ts`.
 */

export type FeedbackQaOutcome = "approved" | "rejected" | "unknown";

export type FeedbackQaOutcomeFilter =
  | "all"
  | "classified"
  | "approved"
  | "rejected"
  | "unknown";

export function getFeedbackQaOutcome(extra: unknown): FeedbackQaOutcome {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) {
    return "unknown";
  }
  const o = extra as Record<string, unknown>;

  const ip = o.is_positive;
  if (ip === true || ip === "true") return "approved";
  if (ip === false || ip === "false") return "rejected";

  const rr =
    typeof o.rejection_reason === "string" && o.rejection_reason.trim().length > 0;
  const rl =
    typeof o.rejection_reason_label === "string" &&
    o.rejection_reason_label.trim().length > 0;
  if (rr || rl) return "rejected";

  return "unknown";
}

export function parseFeedbackQaOutcomeFilter(
  sp: Record<string, string | string[] | undefined>,
): FeedbackQaOutcomeFilter {
  const raw = typeof sp.outcome === "string" ? sp.outcome.trim() : "";
  if (
    raw === "classified" ||
    raw === "approved" ||
    raw === "rejected" ||
    raw === "unknown"
  ) {
    return raw;
  }
  return "all";
}

export function matchesFeedbackQaOutcomeFilter(
  outcome: FeedbackQaOutcome,
  filter: FeedbackQaOutcomeFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "classified") return outcome !== "unknown";
  return outcome === filter;
}

export function feedbackQaOutcomeLabel(outcome: FeedbackQaOutcome): string {
  switch (outcome) {
    case "approved":
      return "QA approved";
    case "rejected":
      return "QA revision";
    default:
      return "QA unknown";
  }
}

export function feedbackQaOutcomeBadgeClass(outcome: FeedbackQaOutcome): string {
  switch (outcome) {
    case "approved":
      return "rounded-full border border-emerald-800/70 bg-emerald-950/50 px-2 py-0.5 text-[11px] font-medium text-emerald-300/95";
    case "rejected":
      return "rounded-full border border-rose-900/60 bg-rose-950/40 px-2 py-0.5 text-[11px] font-medium text-rose-300/90";
    default:
      return "rounded-full border border-zinc-700 bg-zinc-900/80 px-2 py-0.5 text-[11px] font-medium text-zinc-400";
  }
}

export function feedbackQaOutcomeExportLabel(outcome: FeedbackQaOutcome): string {
  return feedbackQaOutcomeLabel(outcome);
}

/** Explicit `is_positive` from import / Fleet ingest (CSV column, `is_positive_feedback` in Fleet). */
export function parseExplicitIsPositive(extra: unknown): boolean | null {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return null;
  const ip = (extra as Record<string, unknown>).is_positive;
  if (ip === true || ip === "true") return true;
  if (ip === false || ip === "false") return false;
  return null;
}

export function feedbackIsPositiveExportLabel(value: boolean | null): string {
  if (value === null) return "";
  return value ? "true" : "false";
}
