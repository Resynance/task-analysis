"use client";

import { useCallback, useEffect, useState } from "react";
import {
  FLEET_SESSION_SETUP_HINT,
  fleetSessionStatusLabel,
  type FleetSessionStatusResponse,
} from "@/lib/fleet-session-client";

export function FleetSessionStatusBanner() {
  const [status, setStatus] = useState<FleetSessionStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/fleet/session", { cache: "no-store" });
      const data = (await res.json()) as FleetSessionStatusResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? `Status request failed (${res.status})`);
      }
      setStatus(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load Fleet session status.");
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function handleRefresh(): Promise<void> {
    setRefreshing(true);
    setError("");
    try {
      const res = await fetch("/api/fleet/session", { method: "POST" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? `Refresh failed (${res.status})`);
      }
      await loadStatus();
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "Failed to refresh Fleet session.");
    } finally {
      setRefreshing(false);
    }
  }

  const healthy =
    status?.fileExists && status.hasRefreshToken && !status.accessTokenExpired;

  return (
    <section
      className={`rounded-2xl border px-4 py-3 text-sm ${
        healthy
          ? "border-emerald-900/50 bg-emerald-950/20 text-emerald-100/90"
          : "border-amber-900/50 bg-amber-950/20 text-amber-100/90"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-zinc-100">Fleet session</p>
          <p className="mt-1 text-zinc-400">
            {loading
              ? "Checking server session…"
              : status
                ? fleetSessionStatusLabel(status)
                : "Could not read session status"}
          </p>
          {!healthy && !loading ? (
            <p className="mt-2 text-xs text-zinc-500">{FLEET_SESSION_SETUP_HINT}</p>
          ) : null}
          {error ? (
            <p className="mt-2 text-xs text-rose-300" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading || refreshing}
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
          >
            Recheck
          </button>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={loading || refreshing || !status?.fileExists}
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
          >
            {refreshing ? "Refreshing…" : "Refresh token"}
          </button>
        </div>
      </div>
    </section>
  );
}
