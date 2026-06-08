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
