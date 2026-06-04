import type { PrismaClient } from "@/generated/prisma/client";
import {
  assertLlmConfigured,
  resolveLlmConfig,
  type ResolvedLlmConfig,
} from "@/lib/llm-config";

/** OpenRouter model used for offboarding authenticity LLM review (report narrative). */
export const OFFBOARDING_AUTHENTICITY_LLM_MODEL = "openai/gpt-4o-mini";

export async function resolveOffboardingAuthenticityLlmConfig(
  prisma: PrismaClient,
): Promise<ResolvedLlmConfig> {
  const cfg = await resolveLlmConfig(prisma);
  const offboardingCfg: ResolvedLlmConfig = {
    ...cfg,
    provider: "openrouter",
    openrouterModel: OFFBOARDING_AUTHENTICITY_LLM_MODEL,
  };
  assertLlmConfigured(offboardingCfg);
  return offboardingCfg;
}
