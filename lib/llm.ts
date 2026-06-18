import OpenAI from "openai";
import { extractOuterJsonObject } from "@/lib/extract-outer-json-object";
import type { ResolvedLlmConfig } from "@/lib/llm-config";
import { assertLlmConfigured } from "@/lib/llm-config";
import {
  fetchLmStudioLoadedContextLength,
  LMSTUDIO_MIN_ANALYZE_CONTEXT,
  resolveLmStudioMaxTokens,
} from "@/lib/lmstudio-context";
import { assertAsciiHttpHeaderValue } from "@/lib/llm-api-key";
import { recordOpenRouterAuditLog } from "@/lib/openrouter-audit-log";
import {
  buildOpenRouterProviderRouting,
  isOpenRouterProviderRoutingRetryableError,
} from "@/lib/openrouter-routing";

type OpenRouterChatCompletionParams =
  OpenAI.Chat.ChatCompletionCreateParamsNonStreaming & {
    provider?: {
      order?: string[];
      allow_fallbacks?: boolean;
    };
  };

function withOpenRouterProviderRouting(
  cfg: ResolvedLlmConfig,
  params: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming,
): OpenRouterChatCompletionParams {
  const routing = buildOpenRouterProviderRouting({
    openrouterProviderOrder: cfg.openrouterProviderOrder,
    openrouterProviderAllowFallbacks: cfg.openrouterProviderAllowFallbacks,
  });
  if (!routing) return params;
  return {
    ...params,
    provider: routing,
  };
}

function asciiHeaderValue(value: string, fallback: string): string {
  const trimmed = value.trim();
  try {
    assertAsciiHttpHeaderValue("Header", trimmed);
    return trimmed || fallback;
  } catch {
    return fallback;
  }
}

/**
 * Thin OpenAI-compatible client factory: **OpenRouter**, **remote OpenAI-compatible API**, or
 * **LM Studio** (local). Model id and base URL come from `ResolvedLlmConfig` (`lib/llm-config.ts`).
 */
export function createLlmClient(cfg: ResolvedLlmConfig): OpenAI {
  assertLlmConfigured(cfg);

  if (cfg.provider === "openrouter") {
    const apiKey = cfg.openrouterApiKey!.trim();
    return new OpenAI({
      baseURL: cfg.openrouterBaseUrl,
      apiKey,
      defaultHeaders: {
        "HTTP-Referer": asciiHeaderValue(
          cfg.openrouterHttpReferer,
          "http://localhost:3000",
        ),
        "X-Title": asciiHeaderValue(cfg.openrouterAppTitle, "task-analysis"),
      },
    });
  }

  if (cfg.provider === "remote_api") {
    return new OpenAI({
      baseURL: cfg.remoteApiBaseUrl,
      apiKey: cfg.remoteApiKey!,
    });
  }

  return new OpenAI({
    baseURL: cfg.lmstudioBaseUrl,
    apiKey: "lm-studio",
  });
}

export function getChatModel(cfg: ResolvedLlmConfig): string {
  if (cfg.provider === "openrouter") return cfg.openrouterModel;
  if (cfg.provider === "remote_api") return cfg.remoteApiModel;
  return cfg.lmstudioModel;
}

type ChatCompletionMessage = OpenAI.Chat.ChatCompletionMessage & {
  /** LM Studio / Qwen thinking models may return chain-of-thought here with empty `content`. */
  reasoning_content?: string | null;
};

/** Prefer `content`; fall back to JSON inside `reasoning_content` when thinking was not fully disabled. */
export function getChatCompletionMessageText(
  message: ChatCompletionMessage | null | undefined,
): string {
  if (!message) return "";
  const content =
    typeof message.content === "string" ? message.content.trim() : "";
  if (content) return content;
  const reasoning = message.reasoning_content?.trim() ?? "";
  if (!reasoning) return "";
  if (reasoning.includes("{") && reasoning.includes("}")) {
    try {
      return extractOuterJsonObject(reasoning);
    } catch {
      // Use full reasoning text below.
    }
  }
  return reasoning;
}

const LMSTUDIO_ANALYZE_SOURCES = new Set([
  "analyze-prompt",
  "analyze-feedback",
]);

async function lmStudioChatCompletion(
  cfg: ResolvedLlmConfig,
  auditSource: string,
  params: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming,
): Promise<OpenAI.Chat.ChatCompletion> {
  const base = cfg.lmstudioBaseUrl.replace(/\/$/, "");
  const model = params.model ?? cfg.lmstudioModel;
  const contextLength = await fetchLmStudioLoadedContextLength(
    cfg.lmstudioBaseUrl,
    model,
  );
  if (
    LMSTUDIO_ANALYZE_SOURCES.has(auditSource) &&
    contextLength != null &&
    contextLength < LMSTUDIO_MIN_ANALYZE_CONTEXT
  ) {
    throw new Error(
      `LM Studio model "${model}" is loaded with context length ${contextLength}, but rubric batch scoring needs at least ${LMSTUDIO_MIN_ANALYZE_CONTEXT}. In LM Studio, open the loaded model → increase **Context Length** (e.g. 8192 or 16384) → reload, then retry.`,
    );
  }
  const max_tokens = resolveLmStudioMaxTokens({
    messages: params.messages,
    requestedMaxTokens: params.max_tokens,
    contextLength,
  });

  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer lm-studio",
    },
    body: JSON.stringify({
      ...params,
      model,
      stream: false,
      max_tokens,
      // Qwen 3.5 thinking models otherwise fill reasoning_content and leave content empty.
      enable_thinking: false,
    }),
  });
  const text = await res.text();
  if (!res.ok) {
    const isHtml = text.trimStart().startsWith("<");
    const body = isHtml
      ? "LM Studio returned an HTML error page (local server crash or overload)."
      : text.slice(0, 500);
    let hint = "";
    if (res.status === 400 && text.includes("Context size")) {
      hint =
        " Increase **Context Length** for this model in LM Studio (loaded instance), or shorten the prompt/guidelines.";
    } else if (res.status >= 500) {
      hint =
        " Try lowering batch concurrency, reloading the model in LM Studio, or restarting the LM Studio server.";
    }
    throw new Error(`LM Studio chat completion failed (${res.status}): ${body}${hint}`);
  }
  try {
    return JSON.parse(text) as OpenAI.Chat.ChatCompletion;
  } catch {
    throw new Error(
      "LM Studio returned a non-JSON response. Reload the model or restart the LM Studio server, then retry.",
    );
  }
}

async function openRouterChatCompletionCreateAudited(
  cfg: ResolvedLlmConfig,
  auditSource: string,
  params: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming,
): Promise<OpenAI.Chat.ChatCompletion> {
  const client = createLlmClient(cfg);
  const routedParams = withOpenRouterProviderRouting(cfg, params);
  const usedProviderRouting = routedParams !== params;

  const attempts: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming[] =
    usedProviderRouting ? [routedParams, params] : [params];

  let lastError: unknown;
  for (const [index, attemptParams] of attempts.entries()) {
    try {
      const completion = await client.chat.completions.create(attemptParams);
      await recordOpenRouterAuditLog({ source: auditSource, completion });
      return completion;
    } catch (error) {
      lastError = error;
      const hasAnotherAttempt = index < attempts.length - 1;
      if (!hasAnotherAttempt || !isOpenRouterProviderRoutingRetryableError(error)) {
        throw error;
      }
    }
  }

  throw lastError;
}

/**
 * Non-streaming chat completion. When the active provider is **OpenRouter**, writes one audit row
 * (tokens + `usage.cost` when the API returns it). LM Studio calls are not logged.
 */
export async function chatCompletionCreateAudited(
  cfg: ResolvedLlmConfig,
  auditSource: string,
  params: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming,
): Promise<OpenAI.Chat.ChatCompletion> {
  if (cfg.provider === "lmstudio") {
    return lmStudioChatCompletion(cfg, auditSource, params);
  }
  if (cfg.provider === "openrouter") {
    return openRouterChatCompletionCreateAudited(cfg, auditSource, params);
  }
  return createLlmClient(cfg).chat.completions.create(params);
}
