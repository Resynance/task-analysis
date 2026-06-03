import { describe, expect, it } from "vitest";
import {
  estimateChatMessageTokens,
  resolveLmStudioMaxTokens,
} from "@/lib/lmstudio-context";

describe("estimateChatMessageTokens", () => {
  it("estimates from string message content", () => {
    const n = estimateChatMessageTokens([
      { role: "system", content: "x".repeat(350) },
      { role: "user", content: "y".repeat(150) },
    ]);
    expect(n).toBeGreaterThan(100);
    expect(n).toBeLessThan(200);
  });
});

describe("resolveLmStudioMaxTokens", () => {
  it("caps requested max_tokens to remaining context", () => {
    const max = resolveLmStudioMaxTokens({
      messages: [{ role: "user", content: "a".repeat(4000) }],
      requestedMaxTokens: 8192,
      contextLength: 4096,
    });
    expect(max).toBeLessThan(8192);
    expect(max).toBeGreaterThanOrEqual(256);
  });

  it("uses a larger completion budget when context allows", () => {
    const max = resolveLmStudioMaxTokens({
      messages: [{ role: "user", content: "short" }],
      requestedMaxTokens: 1200,
      contextLength: 4096,
    });
    expect(max).toBeGreaterThanOrEqual(2048);
    expect(max).toBeLessThanOrEqual(4096);
  });

  it("throws when input alone exceeds context", () => {
    expect(() =>
      resolveLmStudioMaxTokens({
        messages: [{ role: "user", content: "z".repeat(20000) }],
        requestedMaxTokens: 1200,
        contextLength: 4096,
      }),
    ).toThrow(/too long for the LM Studio context/i);
  });
});
