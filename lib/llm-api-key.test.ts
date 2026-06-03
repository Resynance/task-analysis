import { describe, expect, it } from "vitest";
import {
  assertAsciiHttpHeaderValue,
  isPlausibleOpenRouterApiKey,
  validateOpenRouterApiKeyForUse,
} from "@/lib/llm-api-key";

describe("llm-api-key", () => {
  it("rejects non-ASCII header values", () => {
    expect(() => assertAsciiHttpHeaderValue("API key", "sk-or-✓")).toThrow(
      /plain ASCII/i,
    );
  });

  it("accepts plausible OpenRouter keys", () => {
    expect(isPlausibleOpenRouterApiKey("sk-or-v1-abcdefghijklmnopqrst")).toBe(
      true,
    );
  });

  it("rejects pasted error logs as keys", () => {
    expect(() =>
      validateOpenRouterApiKeyForUse(
        "sk-or-v1-abc Unknown argument `lmstudioConcurrency` → prisma",
      ),
    ).toThrow(/invalid|does not look valid/i);
  });
});
