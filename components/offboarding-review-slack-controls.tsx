"use client";

import { useState } from "react";
import type { OffboardingReviewSlackArchiveStatus } from "@/lib/offboarding-review-slackdump";

type Props = {
  initialStatus: OffboardingReviewSlackArchiveStatus;
  onArchiveUpdated?: (status: OffboardingReviewSlackArchiveStatus) => void;
  onFetchError?: (message: string) => void;
  /** Called after a successful slackdump fetch/resume completes. */
  onFetchComplete?: () => void | Promise<void>;
};

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function OffboardingReviewSlackControls({
  initialStatus,
  onArchiveUpdated,
  onFetchError,
  onFetchComplete,
}: Props) {
  const [status, setStatus] = useState(initialStatus);
  const [fetchPending, setFetchPending] = useState(false);

  async function refreshStatus(): Promise<void> {
    const res = await fetch("/api/special-projects/offboarding-review/slack-archive", {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = (await res.json()) as OffboardingReviewSlackArchiveStatus;
    setStatus(data);
    onArchiveUpdated?.(data);
  }

  async function fetchArchive(forceFullRefresh = false): Promise<void> {
    setFetchPending(true);
    onFetchError?.("");
    try {
      const res = await fetch("/api/special-projects/offboarding-review/slack-fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceFullRefresh }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "Slack archive fetch failed.");
      }
      await refreshStatus();
      await onFetchComplete?.();
    } catch (e) {
      onFetchError?.(
        e instanceof Error ? e.message : "Slack archive fetch failed.",
      );
    } finally {
      setFetchPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800/80 px-4 py-3 text-xs text-zinc-500">
      <span>
        Slack archive (#offboarding-task-designers):{" "}
        {status.exists ? (
          <span className="text-emerald-300/90">ready</span>
        ) : (
          <span className="text-amber-300/90">missing</span>
        )}
        {status.exists ? (
          <span className="ml-1 text-zinc-600">· updated {formatWhen(status.updatedAtIso)}</span>
        ) : null}
      </span>
      <button
        type="button"
        disabled={fetchPending}
        onClick={() => void fetchArchive(false)}
        className="rounded-lg border border-amber-800/70 bg-amber-950/40 px-2.5 py-1 text-xs font-medium text-amber-100/95 transition hover:bg-amber-950/55 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {fetchPending
          ? "Fetching from Slack…"
          : status.exists
            ? "Resume slackdump"
            : "Run slackdump"}
      </button>
      {status.exists ? (
        <button
          type="button"
          disabled={fetchPending}
          onClick={() => void fetchArchive(true)}
          className="rounded-lg border border-zinc-700 px-2.5 py-1 text-xs text-zinc-400 transition hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Full re-fetch
        </button>
      ) : null}
    </div>
  );
}
