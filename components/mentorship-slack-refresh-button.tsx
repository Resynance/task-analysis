"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type JobStatus = "idle" | "running" | "succeeded" | "failed";
type RefreshJob = { status: JobStatus } | null;
type ApiShape = { job: RefreshJob; error?: string };

export function MentorshipSlackRefreshButton() {
  const [isRunning, setIsRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/mentorship/slack-refresh", {
        method: "GET",
        cache: "no-store",
      });
      const data = (await res.json()) as ApiShape;
      if (!res.ok) return;
      setIsRunning(data.job?.status === "running");
    } catch {
      // ignore transient status fetch failures in button UI
    }
  }, []);

  useEffect(() => {
    void syncStatus();
  }, [syncStatus]);

  useEffect(() => {
    if (!isRunning) return;
    const tick = async () => {
      await syncStatus();
      timerRef.current = setTimeout(tick, 1500);
    };
    timerRef.current = setTimeout(tick, 1500);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };
  }, [isRunning, syncStatus]);

  const onClick = useCallback(async () => {
    setStarting(true);
    try {
      const res = await fetch("/api/mentorship/slack-refresh", {
        method: "POST",
        cache: "no-store",
      });
      const data = (await res.json()) as ApiShape;
      if (!res.ok) return;
      setIsRunning(data.job?.status === "running");
    } finally {
      setStarting(false);
    }
  }, []);

  return (
    <button
      type="button"
      onClick={() => void onClick()}
      disabled={starting || isRunning}
      className="inline-flex items-center rounded-lg border border-zinc-700 bg-zinc-900/50 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800/70 disabled:cursor-not-allowed disabled:opacity-50"
      title="Refresh archived Slack data for mentorship pods"
    >
      {isRunning ? "Refreshing Slack archives…" : starting ? "Starting…" : "Refresh Slack archives"}
    </button>
  );
}
