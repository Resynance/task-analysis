import type OpenAI from "openai";

const CONTEXT_CACHE_MS = 30_000;

/** Loaded context below this cannot fit the rubric system prompt + a JSON answer reliably. */
export const LMSTUDIO_MIN_ANALYZE_CONTEXT = 8192;
const contextCache = new Map<
  string,
  { fetchedAt: number; contextLength: number | null }
>();

type LmStudioModelsResponse = {
  models?: Array<{
    key?: string;
    loaded_instances?: Array<{
      id?: string;
      config?: { context_length?: number };
    }>;
  }>;
};

/** OpenAI base URL `http://host:1234/v1` → REST root `http://host:1234`. */
export function lmStudioRestRoot(openAiBaseUrl: string): string {
  return openAiBaseUrl.replace(/\/v1\/?$/, "");
}

export function estimateChatMessageTokens(
  messages: OpenAI.Chat.ChatCompletionMessageParam[] | undefined,
): number {
  if (!messages?.length) return 0;
  let chars = 0;
  for (const m of messages) {
    const content = m.content;
    if (typeof content === "string") {
      chars += content.length;
    } else if (Array.isArray(content)) {
      for (const part of content) {
        if (part.type === "text" && typeof part.text === "string") {
          chars += part.text.length;
        }
      }
    }
  }
  // Slightly conservative vs chars/4 so we under-budget completion tokens.
  return Math.ceil(chars / 3.5);
}

export async function fetchLmStudioLoadedContextLength(
  openAiBaseUrl: string,
  modelId: string,
): Promise<number | null> {
  const cacheKey = `${openAiBaseUrl}\0${modelId}`;
  const cached = contextCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CONTEXT_CACHE_MS) {
    return cached.contextLength;
  }

  let contextLength: number | null = null;
  try {
    const root = lmStudioRestRoot(openAiBaseUrl);
    const res = await fetch(`${root}/api/v1/models`, {
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = (await res.json()) as LmStudioModelsResponse;
      for (const model of data.models ?? []) {
        const instances = model.loaded_instances ?? [];
        const matchesModel =
          model.key === modelId ||
          instances.some((inst) => inst.id === modelId);
        if (!matchesModel) continue;
        const inst =
          instances.find((i) => i.id === modelId) ?? instances[0];
        const ctx = inst?.config?.context_length;
        if (typeof ctx === "number" && ctx > 0) {
          contextLength = ctx;
          break;
        }
      }
    }
  } catch {
    // Fall back to conservative budgeting below.
  }

  contextCache.set(cacheKey, { fetchedAt: Date.now(), contextLength });
  return contextLength;
}

export type ResolveLmStudioMaxTokensInput = {
  messages: OpenAI.Chat.ChatCompletionMessageParam[] | undefined;
  requestedMaxTokens: number | null | undefined;
  contextLength: number | null;
};

/**
 * Fit completion budget inside the loaded LM Studio context window.
 * Avoids 400 "Context size has been exceeded" from requesting huge max_tokens.
 */
export function resolveLmStudioMaxTokens(
  input: ResolveLmStudioMaxTokensInput,
): number {
  const inputTokens = estimateChatMessageTokens(input.messages);
  const contextLength = input.contextLength ?? 4096;
  const reserve = 64;
  const minCompletion = 256;

  if (inputTokens + minCompletion + reserve > contextLength) {
    throw new Error(
      `Prompt is too long for the LM Studio context window (${contextLength} tokens loaded, ~${inputTokens} estimated input). Increase **Context Length** when loading the model in LM Studio, or shorten guideline/prompt text.`,
    );
  }

  const maxAllowed = contextLength - inputTokens - reserve;
  const requested = input.requestedMaxTokens ?? 1200;
  // Qwen thinking models may still need a larger completion budget even with thinking disabled.
  const usefulFloor = Math.min(2048, maxAllowed);
  const desired = Math.max(requested, usefulFloor);

  return Math.min(desired, maxAllowed);
}
