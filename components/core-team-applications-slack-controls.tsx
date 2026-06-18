"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { CoreTeamApplicationsSlackArchiveStatus } from "@/lib/core-team-applications-slackdump";
import {
  CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES,
  coreTeamApplicationsSlackChannelShortLabel,
  type CoreTeamApplicationsSlackChannelName,
} from "@/lib/core-team-applications-slack-channels";
import { CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS } from "@/lib/core-team-slack-analysis-shared";

type Props = {
  initialStatus: CoreTeamApplicationsSlackArchiveStatus;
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

export function CoreTeamApplicationsSlackControls({ initialStatus }: Props) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [fetchPending, setFetchPending] = useState(false);
  const [error, setError] = useState("");
  const [selectedChannels, setSelectedChannels] = useState<
    Set<CoreTeamApplicationsSlackChannelName>
  >(() => new Set(CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES));

  const allSelected =
    selectedChannels.size === CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES.length;
  const selectedChannelNames = useMemo(
    () =>
      CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES.filter((name) =>
        selectedChannels.has(name),
      ),
    [selectedChannels],
  );

  async function refreshStatus(): Promise<void> {
    const res = await fetch("/api/special-projects/core-team-applications/slack-archive", {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = (await res.json()) as CoreTeamApplicationsSlackArchiveStatus;
    setStatus(data);
  }

  function toggleChannel(name: CoreTeamApplicationsSlackChannelName): void {
    setSelectedChannels((current) => {
      const next = new Set(current);
      if (next.has(name)) {
        if (next.size === 1) return current;
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  }

  async function fetchArchive(forceFullRefresh = false): Promise<void> {
    if (selectedChannelNames.length === 0) {
      setError("Select at least one channel to update.");
      return;
    }

    setFetchPending(true);
    setError("");
    try {
      const res = await fetch("/api/special-projects/core-team-applications/slack-fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          forceFullRefresh,
          channelNames: allSelected ? undefined : selectedChannelNames,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "Slack archive fetch failed.");
      }
      await refreshStatus();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Slack archive fetch failed.");
    } finally {
      setFetchPending(false);
    }
  }

  const updateLabel = allSelected
    ? status.exists
      ? "Update archive"
      : "Fetch archive"
    : `Update ${selectedChannelNames.length} channel${selectedChannelNames.length === 1 ? "" : "s"}`;

  const fullRefetchLabel = allSelected ? "Full re-fetch" : "Re-fetch selected";

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-zinc-100">Slack archives</p>
          <p className="mt-1 text-xs text-zinc-500">
            Designer channels used for applicant Slack stats and analysis. Full re-fetch
            limits history to the last {CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS} days;
            incremental updates fetch new messages since the last run (stats always use the
            last {CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS} days).
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Core archive:{" "}
            {status.exists ? (
              <span className="text-emerald-300/90">ready</span>
            ) : (
              <span className="text-amber-300/90">missing</span>
            )}
            {status.exists ? (
              <span className="text-zinc-600">
                {" "}
                · updated {formatWhen(status.updatedAtIso)}
                {status.usingWeeklyFallback ? " · using weekly-slack-summary archive" : ""}
              </span>
            ) : null}
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            Mentorship pod channels use{" "}
            <code className="text-zinc-500">mentorship/slackdump-archive</code> (
            <code className="text-zinc-500">npm run mentorship:slack-members -- --fetch</code>).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={fetchPending || selectedChannelNames.length === 0}
            onClick={() => void fetchArchive(false)}
            className="rounded-lg border border-sky-800/70 bg-sky-950/30 px-3 py-1.5 text-xs font-medium text-sky-100 transition hover:bg-sky-950/50 disabled:opacity-50"
          >
            {fetchPending ? "Fetching…" : updateLabel}
          </button>
          <button
            type="button"
            disabled={fetchPending || !status.exists || selectedChannelNames.length === 0}
            onClick={() => void fetchArchive(true)}
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200 disabled:opacity-50"
          >
            {fullRefetchLabel}
          </button>
        </div>
      </div>

      <div className="mt-3 border-t border-zinc-800/70 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[10px] uppercase tracking-wide text-zinc-600">
            Channels to update
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={fetchPending || allSelected}
              onClick={() =>
                setSelectedChannels(new Set(CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES))
              }
              className="text-[10px] text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline disabled:opacity-50"
            >
              Select all
            </button>
          </div>
        </div>
        <ul className="mt-2 flex flex-wrap gap-2">
          {CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES.map((name) => {
            const checked = selectedChannels.has(name);
            return (
              <li key={name}>
                <label
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                    checked
                      ? "border-sky-800/60 bg-sky-950/25 text-sky-100/90"
                      : "border-zinc-800 bg-zinc-950/40 text-zinc-500"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={fetchPending}
                    onChange={() => toggleChannel(name)}
                    className="rounded border-zinc-600 bg-zinc-950 text-sky-600"
                  />
                  <span className="font-[family-name:var(--font-mono)]">
                    #{coreTeamApplicationsSlackChannelShortLabel(name)}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        {!allSelected ? (
          <p className="mt-2 text-[10px] text-zinc-600">
            Incremental update resumes only the selected channels. Other archived channels are
            left unchanged. Full re-fetch re-downloads history for the selection only (all
            channels only wipes the archive when every channel is selected).
          </p>
        ) : null}
      </div>

      {error ? (
        <p className="mt-2 text-xs text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
