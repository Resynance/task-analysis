/** Client-safe: flag reason and task ids for offboarding review exports. */

import { seniorReviewFlagReasonLabel } from "@/lib/senior-review-flags-shared";
import type { OffboardingReviewPerson } from "@/lib/offboarding-review-shared";

const SENIOR_REVIEW_REASONS_RE = /Reasons:\s*([^.]+(?:\([^)]+\))?)\./i;

export type OffboardingReviewFlagContext = {
  reason: string | null;
  flaggedTaskIds: string[];
};

function uniqueTaskIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const id = raw.trim();
    if (!id || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    out.push(id);
  }
  return out;
}

function parseReasonFromNotes(notes: string | null): string | null {
  if (!notes?.trim()) return null;
  const match = notes.match(SENIOR_REVIEW_REASONS_RE);
  return match?.[1]?.trim() || null;
}

function reasonFromSource(source: string | null): string | null {
  const trimmed = source?.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === "manual" || lower === "csv") return null;
  if (/^[a-z0-9_]+$/i.test(trimmed)) {
    return seniorReviewFlagReasonLabel(trimmed);
  }
  return trimmed;
}

/** Resolve why the user was flagged and which tasks were included in the review. */
export function offboardingReviewFlagContextFromPerson(
  person: Pick<
    OffboardingReviewPerson,
    "notes" | "source" | "conclusion" | "relevantTaskIds"
  >,
): OffboardingReviewFlagContext {
  const reason =
    parseReasonFromNotes(person.notes) ??
    person.conclusion?.trim() ??
    reasonFromSource(person.source) ??
    null;

  return {
    reason,
    flaggedTaskIds: uniqueTaskIds(person.relevantTaskIds ?? []),
  };
}
