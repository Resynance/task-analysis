import type { FleetPassAtKRunStats } from "@/lib/fleet-pass-at-k";

export type PassAtKFromExtra = {
  passAtKScore: number | null;
  runStats: FleetPassAtKRunStats | null;
  fetchedAtIso: string | null;
};

function parseRunStats(raw: unknown): FleetPassAtKRunStats | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const sessionCount = typeof o.session_count === "number" ? o.session_count : null;
  if (sessionCount == null) return null;
  return {
    sessionCount,
    passedCount: typeof o.passed_count === "number" ? o.passed_count : 0,
    failedCount: typeof o.failed_count === "number" ? o.failed_count : 0,
    pendingCount: typeof o.pending_count === "number" ? o.pending_count : 0,
  };
}

function coerceScore(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Report score from prompt extra (lower is better). Handles legacy rows synced as Fleet pass rate only. */
export function passAtKReportScoreFromExtra(extra: unknown): number | null {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return null;
  const o = extra as Record<string, unknown>;
  const stored = coerceScore(o.pass_at_k_score);
  const fleetRate = coerceScore(o.pass_at_k_fleet_pass_rate);
  if (fleetRate != null) {
    return stored ?? 1 - fleetRate;
  }
  if (stored != null) return 1 - stored;
  return null;
}

export function getPassAtKFromExtra(extra: unknown): PassAtKFromExtra {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) {
    return { passAtKScore: null, runStats: null, fetchedAtIso: null };
  }
  const o = extra as Record<string, unknown>;
  const fetchedAtIso =
    typeof o.pass_at_k_fetched_at === "string" ? o.pass_at_k_fetched_at : null;
  return {
    passAtKScore: passAtKReportScoreFromExtra(extra),
    runStats: parseRunStats(o.pass_at_k_run_stats),
    fetchedAtIso,
  };
}

export function formatPassAtKPercent(score: number | null): string {
  if (score == null) return "—";
  return `${Math.round(score * 1000) / 10}%`;
}

/** Tailwind text color: lower pass@k report scores are better. */
export function passAtKScoreTextClass(score: number | null): string {
  if (score == null) return "text-zinc-500";
  if (score <= 0.5) return "text-emerald-300/95";
  return "text-rose-300/90";
}
