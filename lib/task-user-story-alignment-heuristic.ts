import {
  indexPromptBodies,
  promptPairSimilarity,
  tokenizePromptText,
} from "@/lib/prompt-text-similarity";
import type { TaskUserStoryAlignmentVerdict } from "@/lib/task-user-story-alignment-types";

const STOPWORDS = new Set([
  "about",
  "after",
  "also",
  "and",
  "are",
  "as",
  "at",
  "be",
  "been",
  "being",
  "but",
  "by",
  "can",
  "for",
  "from",
  "had",
  "has",
  "have",
  "her",
  "him",
  "his",
  "how",
  "into",
  "its",
  "like",
  "may",
  "more",
  "must",
  "need",
  "not",
  "our",
  "she",
  "should",
  "such",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "through",
  "to",
  "use",
  "using",
  "want",
  "was",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "will",
  "with",
  "would",
  "you",
  "your",
]);

export function significantStoryTokens(userStory: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of tokenizePromptText(userStory)) {
    if (token.length < 4 || STOPWORDS.has(token) || seen.has(token)) continue;
    seen.add(token);
    out.push(token);
  }
  return out;
}

export function userStoryKeywordCoveragePercent(
  promptBody: string,
  userStory: string,
): number {
  const keywords = significantStoryTokens(userStory);
  if (keywords.length === 0) return 100;
  const promptTokens = new Set(tokenizePromptText(promptBody));
  const hits = keywords.filter((keyword) => promptTokens.has(keyword)).length;
  return Math.round((hits / keywords.length) * 100);
}

export function promptUserStoryLexicalOverlapPercent(
  promptBody: string,
  userStory: string,
): number {
  const indexed = indexPromptBodies(
    [
      { id: "prompt", body: promptBody },
      { id: "story", body: userStory },
    ],
    1,
  );
  if (indexed.length < 2) return 0;
  return Math.round(promptPairSimilarity(indexed[0]!, indexed[1]!) * 100);
}

export function heuristicMisalignmentFlag(input: {
  keywordCoveragePercent: number;
  lexicalOverlapPercent: number;
  minKeywordCoveragePercent: number;
}): boolean {
  if (input.keywordCoveragePercent < input.minKeywordCoveragePercent) return true;
  if (
    input.keywordCoveragePercent < input.minKeywordCoveragePercent + 15 &&
    input.lexicalOverlapPercent < 8
  ) {
    return true;
  }
  return false;
}

export function isMisalignedVerdict(
  alignment: TaskUserStoryAlignmentVerdict | undefined | null,
): boolean {
  return alignment === "weak" || alignment === "contradicts";
}
