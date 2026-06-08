import type { PrismaClient } from "@/generated/prisma/client";
import { getLlmEnvDefaults } from "@/lib/env";
import {
  validateOpenRouterApiKeyForUse,
  validateRemoteApiKeyForUse,
} from "@/lib/llm-api-key";

/**
 * Resolves effective LLM settings from **SQLite app settings** plus `lib/env` fallbacks, and
 * exposes `assertLlmConfigured` for routes that require a key before calling the model.
 */
const SETTINGS_ID = "default";

export type LlmProviderId = "openrouter" | "lmstudio" | "remote_api";

export type ResolvedLlmConfig = {
  provider: LlmProviderId;
  openrouterBaseUrl: string;
  openrouterModel: string;
  /** OpenRouter provider slugs to prefer (e.g. parasail/fp8). Env-only; not stored in SQLite. */
  openrouterProviderOrder: string[];
  openrouterProviderAllowFallbacks: boolean;
  /** Effective key: DB override if set, otherwise env. */
  openrouterApiKey: string | null;
  lmstudioBaseUrl: string;
  lmstudioModel: string;
  /** Effective parallel batch size when provider is lmstudio (from DB or env). */
  lmstudioConcurrency: number;
  /** Effective parallel batch size when provider is openrouter (from DB or env). */
  openrouterConcurrency: number;
  remoteApiBaseUrl: string;
  remoteApiModel: string;
  remoteApiKey: string | null;
  openrouterHttpReferer: string;
  openrouterAppTitle: string;
  /** Where the OpenRouter key came from (for UI). */
  openrouterApiKeySource: "database" | "environment" | "none";
  /** Where the remote API key came from (for UI). */
  remoteApiKeySource: "database" | "environment" | "none";
};

function pick<T>(db: T | null | undefined, env: T): T {
  return db !== null && db !== undefined && db !== "" ? db : env;
}

function pickInt(
  db: number | null | undefined,
  env: number,
): number {
  if (db !== null && db !== undefined && Number.isFinite(db) && db >= 1) {
    return Math.min(Math.floor(db), 32);
  }
  return env;
}

function clampBatchConcurrency(n: number): number {
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(Math.floor(n), 32);
}

/** Batch analyze parallelism for the active provider (prompt/feedback analyze-pending). */
export function getLlmBatchConcurrency(cfg: ResolvedLlmConfig): number {
  const n =
    cfg.provider === "lmstudio"
      ? cfg.lmstudioConcurrency
      : cfg.provider === "openrouter"
        ? cfg.openrouterConcurrency
        : 1;
  return clampBatchConcurrency(n);
}

function normalizeStoredProvider(raw: string | null | undefined): LlmProviderId {
  if (raw === "lmstudio") return "lmstudio";
  if (raw === "remote_api") return "remote_api";
  return "openrouter";
}

/** JSON `response_format: { type: "json_object" }` — supported for OpenRouter and typical OpenAI-compatible hosted APIs; not used for LM Studio in this app. */
export function supportsChatJsonObjectResponseFormat(
  cfg: ResolvedLlmConfig,
): boolean {
  return cfg.provider === "openrouter" || cfg.provider === "remote_api";
}

export function assertLlmConfigured(cfg: ResolvedLlmConfig): void {
  if (cfg.provider === "openrouter") {
    if (!cfg.openrouterApiKey?.trim()) {
      throw new Error(
        "OpenRouter requires an API key. Add one in LLM settings or set OPENROUTER_API_KEY in the environment.",
      );
    }
    validateOpenRouterApiKeyForUse(cfg.openrouterApiKey);
  }
  if (cfg.provider === "remote_api") {
    if (!cfg.remoteApiKey?.trim()) {
      throw new Error(
        "Hosted OpenAI-compatible API requires an API key. Add one in LLM settings or set REMOTE_API_KEY or OPENAI_API_KEY in the environment.",
      );
    }
    validateRemoteApiKeyForUse(cfg.remoteApiKey);
  }
}

export async function resolveLlmConfig(
  prisma: PrismaClient,
): Promise<ResolvedLlmConfig> {
  const env = getLlmEnvDefaults();

  let row = await prisma.llmSettings.findUnique({
    where: { id: SETTINGS_ID },
  });

  if (!row) {
    row = await prisma.llmSettings.create({
      data: {
        id: SETTINGS_ID,
        provider: env.provider,
        openrouterBaseUrl: env.openrouterBaseUrl,
        openrouterModel: env.openrouterModel,
        openrouterApiKey: null,
        lmstudioBaseUrl: env.lmstudioBaseUrl,
        lmstudioModel: env.lmstudioModel,
        lmstudioConcurrency: env.lmstudioConcurrency,
        openrouterConcurrency: env.openrouterConcurrency,
        remoteApiBaseUrl: env.remoteApiBaseUrl,
        remoteApiModel: env.remoteApiModel,
        remoteApiKey: null,
        openrouterHttpReferer: env.openrouterHttpReferer,
        openrouterAppTitle: env.openrouterAppTitle,
      },
    });
  }

  const dbOrKey = row.openrouterApiKey?.trim() || null;
  const envOrKey = env.openrouterApiKey;
  const effectiveOpenrouterKey = dbOrKey ?? envOrKey ?? null;

  let openrouterApiKeySource: ResolvedLlmConfig["openrouterApiKeySource"] =
    "none";
  if (effectiveOpenrouterKey) {
    openrouterApiKeySource = dbOrKey ? "database" : "environment";
  }

  const dbRemoteKey = row.remoteApiKey?.trim() || null;
  const envRemoteKey = env.remoteApiKey;
  const effectiveRemoteKey = dbRemoteKey ?? envRemoteKey ?? null;

  let remoteApiKeySource: ResolvedLlmConfig["remoteApiKeySource"] = "none";
  if (effectiveRemoteKey) {
    remoteApiKeySource = dbRemoteKey ? "database" : "environment";
  }

  const provider = normalizeStoredProvider(row.provider);

  return {
    provider,
    openrouterBaseUrl: pick(row.openrouterBaseUrl, env.openrouterBaseUrl),
    openrouterModel: pick(row.openrouterModel, env.openrouterModel),
    openrouterProviderOrder: env.openrouterProviderOrder,
    openrouterProviderAllowFallbacks: env.openrouterProviderAllowFallbacks,
    openrouterApiKey: effectiveOpenrouterKey,
    lmstudioBaseUrl: pick(row.lmstudioBaseUrl, env.lmstudioBaseUrl),
    lmstudioModel: pick(row.lmstudioModel, env.lmstudioModel),
    lmstudioConcurrency: pickInt(row.lmstudioConcurrency, env.lmstudioConcurrency),
    openrouterConcurrency: pickInt(
      row.openrouterConcurrency,
      env.openrouterConcurrency,
    ),
    remoteApiBaseUrl: pick(row.remoteApiBaseUrl, env.remoteApiBaseUrl),
    remoteApiModel: pick(row.remoteApiModel, env.remoteApiModel),
    remoteApiKey: effectiveRemoteKey,
    openrouterHttpReferer: pick(
      row.openrouterHttpReferer,
      env.openrouterHttpReferer,
    ),
    openrouterAppTitle: pick(row.openrouterAppTitle, env.openrouterAppTitle),
    openrouterApiKeySource,
    remoteApiKeySource,
  };
}
