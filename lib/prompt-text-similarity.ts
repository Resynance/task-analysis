/** Word-token + shingle Jaccard similarity for prompt bodies (shared with authenticity heuristics). */

export const PROMPT_SHINGLE_SIZE = 5;
const MIN_SHINGLE_SIZE = 2;

/** Collapse whitespace and soften punctuation so minor formatting differences do not zero out overlap. */
export function normalizePromptBody(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizePromptText(text: string): string[] {
  const normalized = normalizePromptBody(text);
  return (
    normalized.match(/[a-z0-9]+(?:'[a-z0-9]+)?/g)?.filter((token) => token.length > 1) ??
    []
  );
}

export function effectiveShingleSize(tokenCount: number): number {
  if (tokenCount < MIN_SHINGLE_SIZE) return 0;
  if (tokenCount < PROMPT_SHINGLE_SIZE) return MIN_SHINGLE_SIZE;
  return PROMPT_SHINGLE_SIZE;
}

export function shinglesFromTokens(
  tokens: string[],
  size: number = PROMPT_SHINGLE_SIZE,
): Set<string> {
  const out = new Set<string>();
  if (size < MIN_SHINGLE_SIZE || tokens.length < size) return out;
  for (let i = 0; i <= tokens.length - size; i++) {
    out.add(tokens.slice(i, i + size).join(" "));
  }
  return out;
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const v of a) {
    if (b.has(v)) intersection += 1;
  }
  return intersection / (a.size + b.size - intersection);
}

export type SimilarityIndexedPrompt = {
  id: string;
  tokens: string[];
  shingles: Set<string>;
};

/** Combined word-shingle and token-bag overlap (whichever is higher). */
export function promptPairSimilarity(a: SimilarityIndexedPrompt, b: SimilarityIndexedPrompt): number {
  const tokenJac = jaccardSimilarity(new Set(a.tokens), new Set(b.tokens));
  const shingleJac = jaccardSimilarity(a.shingles, b.shingles);
  if (a.shingles.size === 0 || b.shingles.size === 0) return tokenJac;
  return Math.max(tokenJac, shingleJac);
}

/**
 * All unordered pairs with combined similarity ≥ `minJaccard`, highest scores first.
 * Caps at `maxPairs` for UI safety on large scopes.
 */
export function findPromptSimilarityPairs(
  prompts: SimilarityIndexedPrompt[],
  options: { minJaccard: number; maxPairs: number },
): Array<{ idA: string; idB: string; jaccard: number }> {
  const out: Array<{ idA: string; idB: string; jaccard: number }> = [];
  const { minJaccard, maxPairs } = options;

  for (let i = 0; i < prompts.length; i++) {
    const a = prompts[i]!;
    for (let j = i + 1; j < prompts.length; j++) {
      const b = prompts[j]!;
      const jaccard = promptPairSimilarity(a, b);
      if (jaccard >= minJaccard) {
        out.push({ idA: a.id, idB: b.id, jaccard });
      }
    }
  }

  out.sort((x, y) => y.jaccard - x.jaccard || x.idA.localeCompare(y.idA));
  return out.slice(0, maxPairs);
}

/**
 * Cross-set pairs: compare every prompt in `setA` against every prompt in `setB`.
 * Only pairs where one id is from setA and the other from setB are returned.
 */
export function findPromptSimilarityPairsCross(
  setA: SimilarityIndexedPrompt[],
  setB: SimilarityIndexedPrompt[],
  options: { minJaccard: number; maxPairs: number },
): Array<{ idA: string; idB: string; jaccard: number }> {
  const out: Array<{ idA: string; idB: string; jaccard: number }> = [];
  const { minJaccard, maxPairs } = options;

  for (const a of setA) {
    for (const b of setB) {
      if (a.id === b.id) continue;
      const jaccard = promptPairSimilarity(a, b);
      if (jaccard >= minJaccard) {
        out.push({ idA: a.id, idB: b.id, jaccard });
      }
    }
  }

  out.sort((x, y) => y.jaccard - x.jaccard || x.idA.localeCompare(y.idA));
  return out.slice(0, maxPairs);
}

/** Highest pairwise score in a bucket (for empty-result diagnostics). */
export function maxPromptSimilarityInBucket(
  prompts: SimilarityIndexedPrompt[],
): number | null {
  let best: number | null = null;
  for (let i = 0; i < prompts.length; i++) {
    const a = prompts[i]!;
    for (let j = i + 1; j < prompts.length; j++) {
      const score = promptPairSimilarity(a, prompts[j]!);
      if (best == null || score > best) best = score;
    }
  }
  return best;
}

export function indexPromptBodies(
  rows: Array<{ id: string; body: string }>,
  minBodyChars = 20,
): SimilarityIndexedPrompt[] {
  const out: SimilarityIndexedPrompt[] = [];
  for (const row of rows) {
    const body = row.body.trim();
    if (body.length < minBodyChars) continue;
    const tokens = tokenizePromptText(body);
    if (tokens.length < 1) continue;
    const shingleSize = effectiveShingleSize(tokens.length);
    const shingles = shinglesFromTokens(tokens, shingleSize);
    out.push({ id: row.id, tokens, shingles });
  }
  return out;
}
