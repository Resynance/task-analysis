"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { requestOpenRouterCreditsRefresh } from "@/lib/openrouter-credits-refresh";
import type {
  WeeklySlackSummaryChannelResult,
  WeeklySlackSummaryRunReport,
} from "@/lib/weekly-slack-summary-types";
import { WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES } from "@/lib/weekly-slack-summary-channels";
import type { WeeklySlackSummaryStreamEvent } from "@/lib/weekly-slack-summary-stream";
import { WeeklySlackSummaryPdfExport } from "@/components/weekly-slack-summary-pdf-export";

type RunProgress = {
  completed: number;
  total: number;
  label: string;
  channelName?: string;
};

type LiveRunMeta = {
  windowStartIso: string;
  windowEndIso: string;
  windowDays: number;
  fetchedFromSlack: boolean;
};

function formatWindowRange(
  windowStartIso: string,
  windowEndIso: string,
  windowDays: number,
): string {
  const start = new Date(windowStartIso);
  const end = new Date(windowEndIso);
  const fmt = (d: Date) =>
    d.toLocaleString("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    });
  return `${fmt(start)} – ${fmt(end)} UTC (${windowDays} days)`;
}

function formatWindow(report: WeeklySlackSummaryRunReport): string {
  return formatWindowRange(
    report.windowStartIso,
    report.windowEndIso,
    report.windowDays,
  );
}

function WeeklySlackSummaryChannelArticle(props: {
  channel: WeeklySlackSummaryChannelResult;
}) {
  const { channel: ch } = props;
  return (
    <article className="rounded-2xl border border-zinc-800/90 bg-zinc-950/40 p-5">
      <header className="mb-4 border-b border-zinc-800/80 pb-3">
        <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-zinc-50">
          #{ch.channelName}
        </h2>
        <p className="mt-1 text-xs text-zinc-500">
          {ch.messageCountInWindow} messages · {ch.uniqueAuthors} authors
          {ch.transcriptTruncated
            ? ` · transcript capped at ${ch.transcriptIncluded} messages`
            : null}
        </p>
      </header>
      {ch.error ? (
        <p className="text-sm text-rose-300/90">{ch.error}</p>
      ) : (
        <div className="prose prose-invert prose-sm max-w-none prose-headings:font-[family-name:var(--font-display)] prose-a:text-amber-200/90">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{ch.summaryMarkdown}</ReactMarkdown>
        </div>
      )}
    </article>
  );
}

export function WeeklySlackSummaryPanel(props: {
  initialReport: WeeklySlackSummaryRunReport | null;
  initialRunId: string | null;
  initialRunAtIso: string | null;
}) {
  const { initialReport, initialRunId, initialRunAtIso } = props;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState<RunProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fetchFromSlack, setFetchFromSlack] = useState(false);
  const [openContext, setOpenContext] = useState(false);
  const [additionalContext, setAdditionalContext] = useState("");
  const [liveChannels, setLiveChannels] = useState<WeeklySlackSummaryChannelResult[]>(
    [],
  );
  const [liveMeta, setLiveMeta] = useState<LiveRunMeta | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const report = initialReport;
  const showingLiveRun = pending && liveChannels.length > 0;

  function applyStreamEvent(event: WeeklySlackSummaryStreamEvent) {
    switch (event.type) {
      case "start":
        setProgress({
          completed: 0,
          total: event.total,
          label: event.fetchingFromSlack
            ? "Starting Slack archive…"
            : "Starting summaries…",
        });
        break;
      case "progress":
        setProgress({
          completed: event.completed,
          total: event.total,
          label: event.label,
          channelName: event.channelName,
        });
        break;
      case "channel_complete":
        setLiveChannels((prev) => [...prev, event.channel]);
        setLiveMeta((prev) => ({
          windowStartIso: event.meta.windowStartIso,
          windowEndIso: event.meta.windowEndIso,
          windowDays: event.meta.windowDays,
          fetchedFromSlack: prev?.fetchedFromSlack ?? fetchFromSlack,
        }));
        setProgress({
          completed: event.completed,
          total: event.total,
          label: `Finished #${event.channel.channelName}`,
          channelName: event.channel.channelName,
        });
        break;
      case "keepalive":
        break;
      case "complete":
        break;
      case "error":
        setError(event.message);
        break;
    }
  }

  function stopRun() {
    abortRef.current?.abort();
  }

  async function handleRun() {
    setPending(true);
    setProgress(null);
    setLiveChannels([]);
    setLiveMeta(null);
    setError(null);
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const res = await fetch("/api/special-projects/weekly-slack-summary/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fetchFromSlack,
          additionalContext: additionalContext.trim() || undefined,
        }),
        signal: ac.signal,
      });

      const contentType = res.headers.get("content-type") ?? "";
      if (!res.ok && !contentType.includes("ndjson")) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      if (!res.body) {
        throw new Error("No response stream from server.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamFailed: string | null = null;
      let runSucceeded = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;

          let event: WeeklySlackSummaryStreamEvent;
          try {
            event = JSON.parse(line) as WeeklySlackSummaryStreamEvent;
          } catch {
            continue;
          }

          if (event.type === "error") {
            streamFailed = event.message;
          }
          if (event.type === "complete" && event.ok) {
            runSucceeded = true;
          }
          applyStreamEvent(event);
        }
      }

      if (streamFailed) {
        throw new Error(streamFailed);
      }
      if (runSucceeded) {
        void requestOpenRouterCreditsRefresh();
        router.refresh();
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") {
        setError("Run cancelled.");
      } else if (e instanceof TypeError) {
        setError(
          "Connection lost before the run finished. If slackdump was archiving, check the dev server terminal — the job may still be running. Try again without “Refresh from Slack first” if you already have a recent archive.",
        );
      } else {
        let msg = e instanceof Error ? e.message : String(e);
        if (
          msg === "Failed to fetch" ||
          msg === "NetworkError when attempting to fetch resource."
        ) {
          msg =
            "Connection lost before the run finished. Leave the tab open on long runs, or uncheck “Refresh from Slack first” to use an existing archive.";
        } else if (msg.length > 4000) {
          msg = `${msg.slice(0, 4000)}…`;
        }
        setError(msg);
      }
    } finally {
      abortRef.current = null;
      setPending(false);
      setProgress(null);
    }
  }

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, (progress.completed / progress.total) * 100)
      : null;
  const progressIndeterminate =
    progress != null &&
    progress.completed === 0 &&
    /archiving/i.test(progress.label);

  const savedLine =
    initialRunAtIso && initialRunId
      ? `Last run ${new Date(initialRunAtIso).toLocaleString("en-US", {
          dateStyle: "medium",
          timeStyle: "short",
        })} · id ${initialRunId.slice(0, 8)}…`
      : null;

  return (
    <div className="flex flex-col gap-8">
      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/35 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
              Generate summary
            </p>
            <p className="mt-1 max-w-2xl text-sm text-zinc-400">
              Reads human messages from a local{" "}
              <code className="text-zinc-500">slackdump.sqlite</code> archive, then calls your
              configured LLM once per channel. Summaries cover the past 7 days ending at the
              latest archived message.
            </p>
            {savedLine ? <p className="mt-2 text-xs text-zinc-500">{savedLine}</p> : null}
          </div>
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={pending}
            className="shrink-0 rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-2 text-sm font-medium text-amber-100/95 transition hover:bg-amber-950/55 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Running…" : "Run weekly summary"}
          </button>
        </div>

        <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm text-zinc-400">
          <input
            type="checkbox"
            checked={fetchFromSlack}
            onChange={(e) => setFetchFromSlack(e.target.checked)}
            disabled={pending}
            className="mt-1"
          />
          <span>
            <span className="text-zinc-300">Refresh from Slack first</span> — runs{" "}
            <code className="text-zinc-500">slackdump archive</code> (Slack tier base rates via{" "}
            <code className="text-zinc-500">config/slackdump-api-limits.toml</code>) for the six
            channels below
            (messages only, no file downloads) into{" "}
            <code className="text-zinc-500">weekly-slack-summary/slackdump-archive/</code>{" "}
            (requires <code className="text-zinc-500">slackdump</code> CLI and workspace auth).
          </span>
        </label>

        <div className="mt-4 border-t border-zinc-800/80 pt-4">
          <button
            type="button"
            onClick={() => setOpenContext((o) => !o)}
            className="text-sm text-zinc-500 underline-offset-2 hover:text-amber-200/90 hover:underline"
          >
            {openContext ? "Hide" : "Add"} extra instructions for the model
          </button>
          {openContext ? (
            <textarea
              value={additionalContext}
              onChange={(e) => setAdditionalContext(e.target.value)}
              rows={4}
              maxLength={8000}
              disabled={pending}
              placeholder="e.g. emphasize rubric changes, onboarding issues, or computer-use rollout…"
              className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600"
            />
          ) : null}
        </div>

        {pending && progress ? (
          <section
            className="mt-4 rounded-lg border border-amber-900/50 bg-amber-950/25 px-4 py-3"
            aria-busy="true"
            aria-label="Weekly summary progress"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-amber-100/95">Running</p>
              {progress.total > 0 ? (
                <span className="font-[family-name:var(--font-mono)] text-xs tabular-nums text-amber-200/70">
                  {progress.completed}/{progress.total} steps
                </span>
              ) : null}
              <button
                type="button"
                onClick={stopRun}
                className="rounded-lg border border-red-800/80 px-3 py-1 text-xs font-medium text-red-200 transition hover:bg-red-950/40"
              >
                Cancel
              </button>
            </div>
            <p className="mt-1 text-sm text-amber-100/85">{progress.label}</p>
            {progress.channelName ? (
              <p className="mt-0.5 font-[family-name:var(--font-mono)] text-[11px] text-amber-200/60">
                #{progress.channelName}
              </p>
            ) : null}
            <div
              className="mt-3 h-2 w-full overflow-hidden rounded-full bg-amber-950/60"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={progress.total > 0 ? progress.total : 100}
              aria-valuenow={
                progress.total > 0 ? progress.completed : undefined
              }
              aria-valuetext={progress.label}
            >
              {progressIndeterminate ? (
                <div className="h-full w-1/3 animate-pulse rounded-full bg-amber-500/90" />
              ) : (
                <div
                  className="h-full rounded-full bg-amber-500 transition-[width] duration-500 ease-out"
                  style={{ width: `${progressPct}%` }}
                />
              )}
            </div>
            <p className="mt-2 text-xs text-amber-200/55">
              Leave this tab open. Each channel summary appears below as soon as that channel
              finishes (archive then summarize when refreshing from Slack). The page reloads once
              the full run is saved.
            </p>
          </section>
        ) : pending ? (
          <p className="mt-4 rounded-lg border border-amber-900/50 bg-amber-950/25 px-3 py-2 text-sm text-amber-100/90">
            Starting…
          </p>
        ) : null}

        {error ? (
          <p className="mt-4 rounded-lg border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-sm text-rose-200/95">
            {error}
          </p>
        ) : null}
      </section>

      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/35 p-5">
        <h2 className="text-sm font-medium text-zinc-200">Channels</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES.map((name) => (
            <li
              key={name}
              className="rounded-full border border-zinc-700 bg-zinc-950/60 px-2.5 py-1 font-[family-name:var(--font-mono)] text-[11px] text-zinc-400"
            >
              #{name}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs leading-relaxed text-zinc-500">
          Archive resolution:{" "}
          <code className="text-zinc-400">weekly-slack-summary/slackdump-archive/slackdump.sqlite</code>
          , then <code className="text-zinc-400">mentorship/slackdump-archive</code>, then{" "}
          <code className="text-zinc-400">SLACKDUMP_SQLITE_PATH</code> / newest{" "}
          <code className="text-zinc-400">~/slackdump_*</code>.
        </p>
      </section>

      {(showingLiveRun || report) && (
        <WeeklySlackSummaryPdfExport
          report={report}
          runId={initialRunId}
          liveChannels={liveChannels}
          liveMeta={liveMeta}
        />
      )}

      {showingLiveRun && liveMeta ? (
        <section className="flex flex-col gap-4">
          <p className="text-sm text-zinc-500">
            Window (this channel):{" "}
            {formatWindowRange(
              liveMeta.windowStartIso,
              liveMeta.windowEndIso,
              liveMeta.windowDays,
            )}
            {liveMeta.fetchedFromSlack ? " · refreshing from Slack" : null}
            {` · ${liveChannels.length}/${WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES.length} channels`}
          </p>
          {liveChannels.map((ch) => (
            <WeeklySlackSummaryChannelArticle key={ch.channelName} channel={ch} />
          ))}
        </section>
      ) : report ? (
        <section className="flex flex-col gap-4">
          <p className="text-sm text-zinc-500">
            Window: {formatWindow(report)}
            {report.fetchedFromSlack ? " · refreshed from Slack" : null}
            {report.archiveUpdatedAtIso
              ? ` · archive mtime ${new Date(report.archiveUpdatedAtIso).toLocaleString()}`
              : null}
          </p>
          {report.channels.map((ch) => (
            <WeeklySlackSummaryChannelArticle key={ch.channelName} channel={ch} />
          ))}
        </section>
      ) : pending ? null : (
        <p className="text-sm text-zinc-500">
          No saved run yet. Click <strong className="font-medium text-zinc-400">Run weekly summary</strong>{" "}
          after you have a slackdump archive that includes these channels.
        </p>
      )}
    </div>
  );
}
