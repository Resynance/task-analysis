import type { PrismaClient } from "@/generated/prisma/client";
import { getLlmEnvDefaults } from "@/lib/env";
import {
  assertLlmConfigured,
  resolveLlmConfig,
  type ResolvedLlmConfig,
} from "@/lib/llm-config";

/** Default OpenRouter model for offboarding authenticity (env `OPENROUTER_MODEL`). */
export const OFFBOARDING_AUTHENTICITY_LLM_MODEL =
  getLlmEnvDefaults().openrouterModel;

export async function resolveOffboardingAuthenticityLlmConfig(
  prisma: PrismaClient,
): Promise<ResolvedLlmConfig> {
  const cfg = await resolveLlmConfig(prisma);
  const offboardingCfg: ResolvedLlmConfig = {
    ...cfg,
    provider: "openrouter",
  };
  assertLlmConfigured(offboardingCfg);
  return offboardingCfg;
}
