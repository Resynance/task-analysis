/** Client-safe: flag reason and task ids for offboarding review exports. */

import {
  aggregateSeniorReviewFlagReasons,
  aggregateSeniorReviewFlaggedBy,
  formatSeniorReviewReviewerNotesForDisplay,
  parseSeniorReviewFlagImportBlocks,
  type OffboardingReviewSeniorFlagDetail,
} from "@/lib/offboarding-review-senior-flag-notes";
import { seniorReviewFlagReasonLabel } from "@/lib/senior-review-flags-shared";
import type { OffboardingReviewPerson } from "@/lib/offboarding-review-shared";

export type { OffboardingReviewSeniorFlagDetail };

const SENIOR_REVIEW_REASONS_RE = /Reasons:\s*([^.]+(?:\([^)]+\))?)\./i;
const SENIOR_REVIEW_FLAGGED_BY_RE =
  /Flagged by:\s*(.+?)(?:\.\s*(?:Flagged tasks|Snapshot)|\.$)/i;
const SENIOR_REVIEW_FLAGGED_BY_ENTRY_RE =
  /(?:^|;\s*)[^;]+?:\s*([^;(]+?)(?:\s*\((?:task [^)]+|\d+ tasks)\))?(?=\s*(?:;|\.|$))/g;

export type OffboardingReviewFlagContext = {
  reason: string | null;
  flaggedBy: string | null;
  reviewerNotes: string | null;
  seniorFlagDetails: OffboardingReviewSeniorFlagDetail[];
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

function uniqueReasonLabels(reasons: string[]): string | null {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of reasons) {
    const reason = raw.trim();
    if (!reason) continue;
    const key = reason.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(reason);
  }
  return out.length > 0 ? out.join("; ") : null;
}

function parseFlaggedByReasons(block: string): string | null {
  const reasons: string[] = [];
  const matches = block.matchAll(SENIOR_REVIEW_FLAGGED_BY_ENTRY_RE);
  for (const match of matches) {
    const reason = match[1]?.trim();
    if (reason) reasons.push(reason);
  }
  return uniqueReasonLabels(reasons);
}

function parseLegacyReasonFromNotes(notes: string | null): string | null {
  if (!notes?.trim()) return null;
  const legacyMatch = notes.match(SENIOR_REVIEW_REASONS_RE);
  if (legacyMatch?.[1]?.trim()) return legacyMatch[1].trim();

  const flaggedByMatch = notes.match(SENIOR_REVIEW_FLAGGED_BY_RE);
  if (flaggedByMatch?.[1]) {
    return parseFlaggedByReasons(flaggedByMatch[1]);
  }
  return null;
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
  const seniorFlagDetails = parseSeniorReviewFlagImportBlocks(person.notes);
  const reason =
    aggregateSeniorReviewFlagReasons(seniorFlagDetails) ??
    parseLegacyReasonFromNotes(person.notes) ??
    person.conclusion?.trim() ??
    reasonFromSource(person.source) ??
    null;
  const flaggedBy = aggregateSeniorReviewFlaggedBy(seniorFlagDetails);
  const reviewerNotes = formatSeniorReviewReviewerNotesForDisplay(seniorFlagDetails);

  return {
    reason,
    flaggedBy,
    reviewerNotes,
    seniorFlagDetails,
    flaggedTaskIds: uniqueTaskIds(person.relevantTaskIds ?? []),
  };
}
