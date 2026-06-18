/** OpenRouter provider routing (see openrouter.ai/docs/guides/routing/provider-selection). */
export type OpenRouterProviderRouting = {
  order: string[];
  allow_fallbacks?: boolean;
};

export function parseOpenRouterProviderOrder(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function parseOpenRouterProviderAllowFallbacks(
  raw: string | undefined,
  fallback = false,
): boolean {
  if (raw == null || raw.trim() === "") return fallback;
  const v = raw.trim().toLowerCase();
  if (v === "1" || v === "true" || v === "yes") return true;
  if (v === "0" || v === "false" || v === "no") return false;
  return fallback;
}

export function buildOpenRouterProviderRouting(input: {
  openrouterProviderOrder: string[];
  openrouterProviderAllowFallbacks: boolean;
}): OpenRouterProviderRouting | null {
  if (input.openrouterProviderOrder.length === 0) return null;
  return {
    order: input.openrouterProviderOrder,
    allow_fallbacks: input.openrouterProviderAllowFallbacks,
  };
}

export function formatOpenRouterProviderLabel(
  order: string[],
): string | null {
  if (order.length === 0) return null;
  return order.join(", ");
}

function openRouterErrorStatus(error: unknown): number | null {
  if (typeof error !== "object" || error === null) return null;
  const record = error as Record<string, unknown>;
  if (typeof record.status === "number") return record.status;
  if (typeof record.statusCode === "number") return record.statusCode;

  const nested = record.error;
  if (typeof nested === "object" && nested !== null) {
    const nestedRecord = nested as Record<string, unknown>;
    if (typeof nestedRecord.code === "number") return nestedRecord.code;
    if (typeof nestedRecord.status === "number") return nestedRecord.status;
  }

  const response = record.response;
  if (typeof response === "object" && response !== null) {
    const responseRecord = response as Record<string, unknown>;
    if (typeof responseRecord.status === "number") return responseRecord.status;
  }

  return null;
}

function openRouterErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "";
}

/** Retry without pinned `provider.order` when the chosen provider is throttled or unavailable. */
export function isOpenRouterProviderRoutingRetryableError(
  error: unknown,
): boolean {
  const status = openRouterErrorStatus(error);
  if (status === 402 || status === 429 || status === 502 || status === 503) {
    return true;
  }

  const message = openRouterErrorMessage(error).toLowerCase();
  return (
    message.includes("402") ||
    message.includes("insufficient credits") ||
    message.includes("429") ||
    message.includes("rate limit") ||
    message.includes("provider returned error")
  );
}
