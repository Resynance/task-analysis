import { z } from "zod";
import {
  parseOpenRouterProviderAllowFallbacks,
  parseOpenRouterProviderOrder,
} from "@/lib/openrouter-routing";

/**
 * Process-environment bootstrap: `DATABASE_URL`, default LLM provider and URLs. These are env
 * defaults; persisted app settings can override LLM fields (`lib/llm-config.ts`).
 */
const providerSchema = z.enum(["openrouter", "lmstudio", "remote_api"]);

/** Required for Prisma / SQLite bootstrap only. */
export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url?.trim()) {
    throw new Error("DATABASE_URL is required");
  }
  return url;
}

const DEFAULT_BATCH_CONCURRENCY = 3;

function parseBatchConcurrencyEnv(
  raw: string | undefined,
  fallback = DEFAULT_BATCH_CONCURRENCY,
): number {
  const n = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(n, 32);
}

/** Baseline LLM values from environment (overridden by app settings when present). */
export function getLlmEnvDefaults() {
  const providerRaw = process.env.LLM_PROVIDER ?? "openrouter";
  const provider = providerSchema.safeParse(providerRaw).success
    ? (providerRaw as z.infer<typeof providerSchema>)
    : "openrouter";

  const remoteApiKey =
    process.env.REMOTE_API_KEY?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    null;

  // Empty default: do not pin a provider unless OPENROUTER_PROVIDER_ORDER is set explicitly.
  const openrouterProviderOrderRaw = process.env.OPENROUTER_PROVIDER_ORDER ?? "";

  return {
    provider,
    openrouterBaseUrl:
      process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1",
    openrouterModel:
      process.env.OPENROUTER_MODEL ?? "deepseek/deepseek-v4-flash",
    openrouterProviderOrder: parseOpenRouterProviderOrder(
      openrouterProviderOrderRaw,
    ),
    openrouterProviderAllowFallbacks: parseOpenRouterProviderAllowFallbacks(
      process.env.OPENROUTER_PROVIDER_ALLOW_FALLBACKS,
      true,
    ),
    openrouterApiKey: process.env.OPENROUTER_API_KEY?.trim() ?? null,
    lmstudioBaseUrl:
      process.env.LMSTUDIO_BASE_URL ?? "http://127.0.0.1:1234/v1",
    lmstudioModel: process.env.LMSTUDIO_MODEL ?? "local-model",
    lmstudioConcurrency: parseBatchConcurrencyEnv(
      process.env.LMSTUDIO_CONCURRENCY,
    ),
    openrouterConcurrency: parseBatchConcurrencyEnv(
      process.env.OPENROUTER_CONCURRENCY,
    ),
    remoteApiBaseUrl:
      process.env.REMOTE_API_BASE_URL ?? "https://api.openai.com/v1",
    remoteApiModel: process.env.REMOTE_API_MODEL ?? "gpt-4o-mini",
    remoteApiKey,
    openrouterHttpReferer:
      process.env.OPENROUTER_HTTP_REFERER ?? "http://localhost:3000",
    openrouterAppTitle: process.env.OPENROUTER_APP_TITLE ?? "task-analysis",
  };
}
