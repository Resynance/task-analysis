"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type JobStatus = "idle" | "running" | "succeeded" | "failed";

type RefreshJob = {
  id: string;
  status: JobStatus;
  startedAtIso: string;
  finishedAtIso: string | null;
  exitCode: number | null;
  lines: string[];
  lineCount: number;
  command: string;
};

type ApiShape = { job: RefreshJob | null; error?: string };

function statusTone(status: JobStatus | null): string {
  if (status === "running") return "text-amber-300";
  if (status === "succeeded") return "text-emerald-300";
  if (status === "failed") return "text-rose-300";
  return "text-zinc-400";
}

function statusLabel(status: JobStatus | null): string {
  if (!status) return "Not started";
  if (status === "running") return "Running";
  if (status === "succeeded") return "Succeeded";
  if (status === "failed") return "Failed";
  return "Idle";
}

function formatIso(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function MentorshipSlackRefreshPanel() {
  const [job, setJob] = useState<RefreshJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isRunning = job?.status === "running";

  const poll = useCallback(async () => {
    try {
      const res = await fetch("/api/mentorship/slack-refresh", {
        method: "GET",
        cache: "no-store",
      });
      const data = (await res.json()) as ApiShape;
      if (!res.ok) {
        setError(data.error ?? "Failed to read refresh status.");
        return;
      }
      setJob(data.job);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to read refresh status.");
    }
  }, []);

  useEffect(() => {
    void poll();
  }, [poll]);

  useEffect(() => {
    if (!isRunning) return;
    const tick = async () => {
      await poll();
      timerRef.current = setTimeout(tick, 1500);
    };
    timerRef.current = setTimeout(tick, 1500);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };
  }, [isRunning, poll]);

  const recentLines = useMemo(() => {
    if (!job) return [];
    return job.lines.slice(-40);
  }, [job]);

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/35 p-5">
      <div>
        <p className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
          Slack archive refresh progress
        </p>
        <p className={`mt-2 text-xs ${statusTone(job?.status ?? null)}`}>
          Status: {statusLabel(job?.status ?? null)}
          {job ? ` · lines ${job.lineCount}` : ""}
        </p>
      </div>

      {error ? (
        <p className="mt-3 rounded-lg border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-sm text-rose-200/95">
          {error}
        </p>
      ) : null}

      {job ? (
        <div className="mt-4 space-y-3">
          <div className="grid gap-2 text-xs text-zinc-500 sm:grid-cols-3">
            <p>Started: {formatIso(job.startedAtIso)}</p>
            <p>Finished: {formatIso(job.finishedAtIso)}</p>
            <p>Exit code: {job.exitCode == null ? "—" : String(job.exitCode)}</p>
          </div>
          <pre className="max-h-72 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 text-xs leading-relaxed text-zinc-300">
            {recentLines.length > 0
              ? recentLines.join("\n")
              : "No output yet. Logs will appear here."}
          </pre>
        </div>
      ) : null}
    </section>
  );
}
