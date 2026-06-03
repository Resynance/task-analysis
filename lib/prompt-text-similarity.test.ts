import { describe, expect, it } from "vitest";
import {
  findPromptSimilarityPairs,
  indexPromptBodies,
  jaccardSimilarity,
  promptPairSimilarity,
  shinglesFromTokens,
  tokenizePromptText,
} from "@/lib/prompt-text-similarity";

describe("prompt-text-similarity", () => {
  it("tokenizePromptText keeps words and numbers", () => {
    expect(tokenizePromptText("Open QuickBooks and post invoice #42")).toEqual([
      "open",
      "quickbooks",
      "and",
      "post",
      "invoice",
      "42",
    ]);
  });

  it("jaccardSimilarity is 1 for identical shingles", () => {
    const tokens = tokenizePromptText(
      "open the harbor app and create a new customer record with address",
    );
    const s = shinglesFromTokens(tokens);
    expect(jaccardSimilarity(s, new Set(s))).toBe(1);
  });

  it("finds high-overlap pairs and skips unrelated prompts", () => {
    const base =
      "Open QuickBooks Online and create a vendor bill for office supplies dated today";
    const near =
      "Open QuickBooks Online and create a vendor bill for office supplies dated yesterday";
    const far = "Navigate to the funnel dashboard and export weekly metrics as CSV";

    const indexed = indexPromptBodies([
      { id: "a", body: base },
      { id: "b", body: near },
      { id: "c", body: far },
    ]);

    const pairs = findPromptSimilarityPairs(indexed, {
      minJaccard: 0.2,
      maxPairs: 10,
    });

    const ab = pairs.find((p) => p.idA === "a" && p.idB === "b");
    expect(ab).toBeDefined();
    expect(ab!.jaccard).toBeGreaterThan(0.35);
    expect(pairs.some((p) => p.idA === "a" && p.idB === "c")).toBe(false);
  });

  it("detects near-duplicates on short prompts via token overlap", () => {
    const a = "Open QuickBooks and create an invoice for Acme Corp";
    const b = "Open QuickBooks and create an invoice for Beta LLC";

    const indexed = indexPromptBodies([
      { id: "a", body: a },
      { id: "b", body: b },
    ]);
    expect(indexed).toHaveLength(2);
    expect(promptPairSimilarity(indexed[0]!, indexed[1]!)).toBeGreaterThan(0.5);

    const pairs = findPromptSimilarityPairs(indexed, {
      minJaccard: 0.35,
      maxPairs: 10,
    });
    expect(pairs).toHaveLength(1);
  });

  it("treats punctuation-only differences as similar", () => {
    const a = "Open QuickBooks — create a vendor bill, dated 3/1/2026.";
    const b = "Open QuickBooks - create a vendor bill dated 3/1/2026";

    const indexed = indexPromptBodies([
      { id: "a", body: a },
      { id: "b", body: b },
    ]);
    expect(promptPairSimilarity(indexed[0]!, indexed[1]!)).toBeGreaterThan(0.6);
  });
});
