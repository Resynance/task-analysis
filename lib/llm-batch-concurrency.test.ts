import { describe, expect, it } from "vitest";
import { getLlmBatchConcurrency } from "@/lib/llm-config";
import { forEachWithConcurrency } from "@/lib/run-with-concurrency";
import type { ResolvedLlmConfig } from "@/lib/llm-config";

function cfg(
  partial: Partial<ResolvedLlmConfig> & Pick<ResolvedLlmConfig, "provider">,
): ResolvedLlmConfig {
  return {
    provider: partial.provider,
    openrouterBaseUrl: "",
    openrouterModel: "",
    openrouterProviderOrder: [],
    openrouterProviderAllowFallbacks: false,
    openrouterApiKey: null,
    lmstudioBaseUrl: "",
    lmstudioModel: "",
    lmstudioConcurrency: partial.lmstudioConcurrency ?? 3,
    openrouterConcurrency: partial.openrouterConcurrency ?? 3,
    remoteApiBaseUrl: "",
    remoteApiModel: "",
    remoteApiKey: null,
    openrouterHttpReferer: "",
    openrouterAppTitle: "",
    openrouterApiKeySource: "none",
    remoteApiKeySource: "none",
    ...partial,
  };
}

describe("getLlmBatchConcurrency", () => {
  it("returns 1 for remote_api", () => {
    expect(getLlmBatchConcurrency(cfg({ provider: "remote_api" }))).toBe(1);
  });

  it("uses openrouter concurrency when provider is openrouter", () => {
    expect(
      getLlmBatchConcurrency(
        cfg({ provider: "openrouter", openrouterConcurrency: 5 }),
      ),
    ).toBe(5);
  });

  it("uses lmstudio concurrency when provider is lmstudio", () => {
    expect(
      getLlmBatchConcurrency(
        cfg({ provider: "lmstudio", lmstudioConcurrency: 3 }),
      ),
    ).toBe(3);
  });

  it("clamps invalid values to at least 1", () => {
    expect(
      getLlmBatchConcurrency(
        cfg({ provider: "lmstudio", lmstudioConcurrency: 0 }),
      ),
    ).toBe(1);
  });
});

describe("forEachWithConcurrency", () => {
  it("runs at most limit workers in parallel", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const order: number[] = [];

    await forEachWithConcurrency([0, 1, 2, 3, 4], 2, async (n) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      order.push(n);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
    });

    expect(maxInFlight).toBeLessThanOrEqual(2);
    expect(order.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
  });
});
