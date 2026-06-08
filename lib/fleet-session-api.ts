import { getFleetCookie, getFleetSessionStatus, refreshFleetSession } from "@/lib/fleet-session-manager";
import { loadOffboardingFleetApiConfig } from "@/lib/offboarding-fleet-api-config";

function fleetSupabaseRef(): string | null {
  try {
    return loadOffboardingFleetApiConfig().supabaseRef;
  } catch {
    return null;
  }
}

/** Resolve a Fleet browser cookie for server/API handlers (stored session, auto-refresh). */
export async function resolveFleetCookieForRequest(
  optionalCookie?: string | null,
): Promise<string> {
  return getFleetCookie({
    cookie: optionalCookie?.trim() || null,
    supabaseRef: fleetSupabaseRef(),
    refresh: true,
  });
}

export function fleetSessionErrorStatus(message: string): number {
  const lower = message.toLowerCase();
  if (
    lower.includes("no fleet session") ||
    lower.includes("session cookie is missing") ||
    lower.includes("session refresh failed") ||
    lower.includes("refresh failed") ||
    lower.includes("unauthorized") ||
    (lower.includes("session") && lower.includes("expired"))
  ) {
    return 401;
  }
  if (
    lower.includes("not configured") ||
    lower.includes("missing supabase credentials") ||
    lower.includes("fleet-api-config")
  ) {
    return 503;
  }
  return 500;
}

export function fleetSessionErrorJson(error: unknown): { error: string; status: number } {
  const message = error instanceof Error ? error.message : String(error);
  return { error: message, status: fleetSessionErrorStatus(message) };
}

export { getFleetSessionStatus, refreshFleetSession };
