/** Client-safe format/parse for senior review flag details in offboarding notes. */

import type { SeniorReviewFlagPerson, SeniorReviewFlagRow } from "@/lib/senior-review-flags-types";

export const OFFBOARDING_SENIOR_REVIEW_FLAG_BLOCK_START = "--- senior review flag ---";
export const OFFBOARDING_SENIOR_REVIEW_FLAG_BLOCK_END = "--- end senior review flag ---";

export type OffboardingReviewSeniorFlagDetail = {
  reason: string;
  flaggedBy: string;
  reviewerNote: string | null;
};

export function formatSeniorReviewFlagPersonDisplayName(
  person: SeniorReviewFlagPerson,
): string {
  return person.fullName?.trim() || person.email?.trim() || "Unknown flagger";
}

function formatSingleSeniorReviewFlagBlock(flag: SeniorReviewFlagRow): string {
  const lines = [
    OFFBOARDING_SENIOR_REVIEW_FLAG_BLOCK_START,
    `Reason: ${flag.reasonLabel.trim()}`,
    `Flagged by: ${formatSeniorReviewFlagPersonDisplayName(flag.flagger)}`,
  ];
  const note = flag.note?.trim();
  if (note) {
    lines.push("Reviewer note:", note);
  }
  lines.push(OFFBOARDING_SENIOR_REVIEW_FLAG_BLOCK_END);
  return lines.join("\n");
}

export function formatSeniorReviewFlagImportBlocks(
  flags: SeniorReviewFlagRow[],
): string | null {
  if (flags.length === 0) return null;
  return flags.map(formatSingleSeniorReviewFlagBlock).join("\n\n");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function parseSeniorReviewFlagImportBlocks(
  notes: string | null,
): OffboardingReviewSeniorFlagDetail[] {
  if (!notes?.trim()) return [];

  const blockRe = new RegExp(
    `${escapeRegExp(OFFBOARDING_SENIOR_REVIEW_FLAG_BLOCK_START)}\\s*\\n([\\s\\S]*?)\\n${escapeRegExp(OFFBOARDING_SENIOR_REVIEW_FLAG_BLOCK_END)}`,
    "g",
  );

  const details: OffboardingReviewSeniorFlagDetail[] = [];
  for (const match of notes.matchAll(blockRe)) {
    const body = match[1]?.trim();
    if (!body) continue;

    const reason = body.match(/^Reason:\s*(.+)$/m)?.[1]?.trim();
    const flaggedBy = body.match(/^Flagged by:\s*(.+)$/m)?.[1]?.trim();
    if (!reason || !flaggedBy) continue;

    let reviewerNote: string | null = null;
    const noteMatch = body.match(/^Reviewer note:\s*\n([\s\S]*)$/m);
    if (noteMatch?.[1]) {
      reviewerNote = noteMatch[1].trim() || null;
    }

    details.push({ reason, flaggedBy, reviewerNote });
  }
  return details;
}

export function uniqueSeniorReviewFlagValues(values: string[]): string | null {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out.length > 0 ? out.join("; ") : null;
}

export function aggregateSeniorReviewFlagReasons(
  details: OffboardingReviewSeniorFlagDetail[],
): string | null {
  return uniqueSeniorReviewFlagValues(details.map((detail) => detail.reason));
}

export function aggregateSeniorReviewFlaggedBy(
  details: OffboardingReviewSeniorFlagDetail[],
): string | null {
  return uniqueSeniorReviewFlagValues(details.map((detail) => detail.flaggedBy));
}

export function formatSeniorReviewReviewerNotesForDisplay(
  details: OffboardingReviewSeniorFlagDetail[],
): string | null {
  const withNotes = details.filter((detail) => detail.reviewerNote?.trim());
  if (withNotes.length === 0) return null;
  if (withNotes.length === 1) {
    return withNotes[0]!.reviewerNote!.trim();
  }
  return withNotes
    .map(
      (detail) =>
        `${detail.reason} (flagged by ${detail.flaggedBy}):\n${detail.reviewerNote!.trim()}`,
    )
    .join("\n\n");
}
