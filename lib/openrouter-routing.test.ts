import { describe, expect, it } from "vitest";
import {
  buildOpenRouterProviderRouting,
  parseOpenRouterProviderAllowFallbacks,
  parseOpenRouterProviderOrder,
} from "@/lib/openrouter-routing";

describe("parseOpenRouterProviderOrder", () => {
  it("parses comma-separated provider slugs", () => {
    expect(parseOpenRouterProviderOrder("parasail/fp8")).toEqual([
      "parasail/fp8",
    ]);
    expect(parseOpenRouterProviderOrder("parasail/fp8, chutes/fp8")).toEqual([
      "parasail/fp8",
      "chutes/fp8",
    ]);
  });

  it("returns empty for blank input", () => {
    expect(parseOpenRouterProviderOrder(undefined)).toEqual([]);
    expect(parseOpenRouterProviderOrder("  ")).toEqual([]);
  });
});

describe("parseOpenRouterProviderAllowFallbacks", () => {
  it("defaults to false when unset", () => {
    expect(parseOpenRouterProviderAllowFallbacks(undefined)).toBe(false);
  });

  it("parses truthy and falsy strings", () => {
    expect(parseOpenRouterProviderAllowFallbacks("true")).toBe(true);
    expect(parseOpenRouterProviderAllowFallbacks("false")).toBe(false);
  });
});

describe("buildOpenRouterProviderRouting", () => {
  it("builds routing payload for OpenRouter requests", () => {
    expect(
      buildOpenRouterProviderRouting({
        openrouterProviderOrder: ["parasail/fp8"],
        openrouterProviderAllowFallbacks: false,
      }),
    ).toEqual({
      order: ["parasail/fp8"],
      allow_fallbacks: false,
    });
  });

  it("returns null when no provider order is configured", () => {
    expect(
      buildOpenRouterProviderRouting({
        openrouterProviderOrder: [],
        openrouterProviderAllowFallbacks: true,
      }),
    ).toBeNull();
  });
});
