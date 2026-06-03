import type {
  FleetGradedAssessmentRow,
  FleetGradedAssessmentsExport,
} from "@/lib/fleet-graded-assessments";
import {
  findPromptSimilarityPairs,
  indexPromptBodies,
  maxPromptSimilarityInBucket,
} from "@/lib/prompt-text-similarity";

const DEFAULT_MAX_PAIRS = 250;

export const FLEET_GRADED_SIMILARITY_MIN_BODY_CHARS = 20;

export type FleetGradedSimilarityPair = {
  assessmentIdA: string;
  assessmentIdB: string;
  writerLabelA: string;
  writerLabelB: string;
  writerEmailA: string | null;
  writerEmailB: string | null;
  jaccardPercent: number;
  previewA: string;
  previewB: string;
};

export type FleetGradedSimilarityResult = {
  minJaccardPercent: number;
  maxPairs: number;
  totalRows: number;
  comparableCount: number;
  skippedShortPrompt: number;
  pairsCompared: number;
  pairCount: number;
  cappedPairs: boolean;
  maxOverlapPercent: number | null;
  pairs: FleetGradedSimilarityPair[];
};

function writerLabel(row: FleetGradedAssessmentRow): string {
  const name = row.writerName?.trim();
  const email = row.writerEmail?.trim();
  if (name && email) return `${name} (${email})`;
  if (email) return email;
  if (name) return name;
  return row.assessmentId.slice(0, 8);
}

function previewText(text: string, max = 220): string {
  const t = text.trim().replace(/\s+/g, " ");
  return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}

/**
 * Pairwise similarity over `submittedPrompt` for rows in a Fleet graded-assessments export.
 * Uses the same token + shingle Jaccard logic as the prompt library similarity check.
 */
export function runFleetGradedAssessmentsSimilarityCheck(
  data: FleetGradedAssessmentsExport,
  options: { minJaccardPercent: number; maxPairs?: number },
): FleetGradedSimilarityResult {
  const maxPairs = options.maxPairs ?? DEFAULT_MAX_PAIRS;
  const minJaccard = Math.min(100, Math.max(0, options.minJaccardPercent)) / 100;

  const rows = data.assessments;
  const totalRows = rows.length;

  const byId = new Map<string, FleetGradedAssessmentRow>();
  for (const r of rows) {
    byId.set(r.assessmentId, r);
  }

  const indexed = indexPromptBodies(
    rows
      .map((r) => ({
        id: r.assessmentId,
        body: (r.submittedPrompt ?? "").trim(),
      }))
      .filter((x) => x.body.length > 0),
    FLEET_GRADED_SIMILARITY_MIN_BODY_CHARS,
  );

  const comparableCount = indexed.length;
  const skippedShortPrompt = totalRows - comparableCount;

  const pairsCompared =
    comparableCount >= 2 ? (comparableCount * (comparableCount - 1)) / 2 : 0;

  if (comparableCount < 2) {
    return {
      minJaccardPercent: options.minJaccardPercent,
      maxPairs,
      totalRows,
      comparableCount,
      skippedShortPrompt,
      pairsCompared: 0,
      pairCount: 0,
      cappedPairs: false,
      maxOverlapPercent: null,
      pairs: [],
    };
  }

  const raw = findPromptSimilarityPairs(indexed, { minJaccard, maxPairs });
  const maxOverlap = maxPromptSimilarityInBucket(indexed);
  const maxOverlapPercent =
    maxOverlap == null ? null : Math.round(maxOverlap * 1000) / 10;

  const pairs: FleetGradedSimilarityPair[] = raw.map((p) => {
    const ra = byId.get(p.idA)!;
    const rb = byId.get(p.idB)!;
    const bodyA = (ra.submittedPrompt ?? "").trim();
    const bodyB = (rb.submittedPrompt ?? "").trim();
    return {
      assessmentIdA: p.idA,
      assessmentIdB: p.idB,
      writerLabelA: writerLabel(ra),
      writerLabelB: writerLabel(rb),
      writerEmailA: ra.writerEmail,
      writerEmailB: rb.writerEmail,
      jaccardPercent: Math.round(p.jaccard * 1000) / 10,
      previewA: previewText(bodyA),
      previewB: previewText(bodyB),
    };
  });

  return {
    minJaccardPercent: options.minJaccardPercent,
    maxPairs,
    totalRows,
    comparableCount,
    skippedShortPrompt,
    pairsCompared,
    pairCount: pairs.length,
    cappedPairs: pairs.length >= maxPairs,
    maxOverlapPercent,
    pairs,
  };
}

export function parseFleetGradedSimilarityMinPercent(
  raw: string | string[] | undefined,
): number {
  const s = Array.isArray(raw) ? raw[0] : raw;
  const n = Number.parseInt(s ?? "25", 10);
  if (!Number.isFinite(n) || n < 0) return 25;
  if (n > 100) return 100;
  return n;
}

export function shouldRunFleetGradedSimilarity(
  raw: string | string[] | undefined,
): boolean {
  const s = Array.isArray(raw) ? raw[0] : raw;
  if (typeof s !== "string") return false;
  return s === "1" || s.toLowerCase() === "true" || s.toLowerCase() === "yes";
}
