/** Dispatched on `window` when OpenRouter usage may have changed (debounced). */
export const OPENROUTER_CREDITS_REFRESH_EVENT = "openrouter-credits-refresh";

/** Background poll while the header badge is mounted (balance also refreshes after LLM use). */
export const OPENROUTER_CREDITS_POLL_MS = 5 * 60 * 1000;

/** Coalesce rapid LLM calls (e.g. batch) into a single balance refresh. */
export const OPENROUTER_CREDITS_REFRESH_DEBOUNCE_MS = 2_000;

/** Minimum gap between client fetches (event-driven refreshes still respect this). */
export const OPENROUTER_CREDITS_MIN_FETCH_MS = 15_000;

let debounceTimer: ReturnType<typeof setTimeout> | null = null;

/** Coalesce rapid LLM calls (e.g. batch) into a single balance refresh. */
export function requestOpenRouterCreditsRefresh(): void {
  if (typeof window === "undefined") return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    window.dispatchEvent(new CustomEvent(OPENROUTER_CREDITS_REFRESH_EVENT));
  }, OPENROUTER_CREDITS_REFRESH_DEBOUNCE_MS);
}
