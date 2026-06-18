import { describe, expect, it } from "vitest";
import {
  buildOpenRouterProviderRouting,
  isOpenRouterProviderRoutingRetryableError,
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

describe("isOpenRouterProviderRoutingRetryableError", () => {
  it("detects throttling, billing, and provider availability errors", () => {
    expect(isOpenRouterProviderRoutingRetryableError({ status: 402 })).toBe(true);
    expect(isOpenRouterProviderRoutingRetryableError({ status: 429 })).toBe(true);
    expect(isOpenRouterProviderRoutingRetryableError({ status: 502 })).toBe(true);
    expect(isOpenRouterProviderRoutingRetryableError({ status: 503 })).toBe(true);
    expect(isOpenRouterProviderRoutingRetryableError({ status: 400 })).toBe(false);
  });

  it("detects provider errors from message text", () => {
    expect(
      isOpenRouterProviderRoutingRetryableError(
        new Error("402 Insufficient credits. Add more using https://openrouter.ai/settings/credits"),
      ),
    ).toBe(true);
    expect(
      isOpenRouterProviderRoutingRetryableError(
        new Error("429 Provider returned error"),
      ),
    ).toBe(true);
    expect(
      isOpenRouterProviderRoutingRetryableError(
        new Error("OpenRouter rate limit exceeded"),
      ),
    ).toBe(true);
  });
});
