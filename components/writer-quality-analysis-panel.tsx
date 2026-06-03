"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { WriterQualityAnalysisReport } from "@/lib/writer-quality-analysis-types";

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function scorePill(score: string | null): string {
  if (!score) return "text-zinc-500";
  switch (score) {
    case "EXCELLENT":
      return "text-emerald-300/90";
    case "AVERAGE":
      return "text-sky-300/90";
    case "POOR":
      return "text-rose-300/90";
    case "PRUNED":
      return "text-zinc-400";
    default:
      return "text-zinc-400";
  }
}

export function WriterQualityAnalysisPanel(props: {
  report: WriterQualityAnalysisReport | null;
  loadError: string | null;
  archivePathDisplay: string;
}) {
  const { report, loadError, archivePathDisplay } = props;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  async function refreshArchive() {
    setPending(true);
    setFetchError(null);
    try {
      const res = await fetch(
        "/api/special-projects/writer-quality-analysis/refresh",
        { method: "POST" },
      );
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "Archive refresh failed.");
      }
      router.refresh();
    } catch (e) {
      setFetchError(e instanceof Error ? e.message : "Archive refresh failed.");
    } finally {
      setPending(false);
    }
  }

  const error = loadError ?? fetchError;

  return (
    <div className="flex flex-col gap-8">
      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/35 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-zinc-400">
              Reads <code className="text-zinc-500">#{report?.channelName ?? "writer-quality-alerts"}</code>{" "}
              from a local slackdump archive, lists writers flagged in the last{" "}
              {report?.windowDays ?? 7} days, and shows their imported tasks from the same window.
            </p>
            <p className="mt-2 text-xs text-zinc-600">
              Archive path:{" "}
              <code className="text-zinc-500">{archivePathDisplay}</code>
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshArchive()}
            disabled={pending}
            className="shrink-0 rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-2 text-sm font-medium text-amber-100/95 transition hover:bg-amber-950/55 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Fetching from Slack…" : "Refresh Slack archive"}
          </button>
        </div>
        {error ? (
          <p className="mt-4 rounded-lg border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-sm text-rose-200/95">
            {error}
          </p>
        ) : null}
      </section>

      {report ? (
        <>
          <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
            <h2 className="text-lg font-semibold text-zinc-100">Summary</h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs uppercase tracking-wider text-zinc-600">
                  Flagged writers
                </dt>
                <dd className="mt-1 font-mono text-zinc-200">
                  {report.flaggedWriters.length}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-zinc-600">
                  Alert messages
                </dt>
                <dd className="mt-1 font-mono text-zinc-200">
                  {report.alertMessageCount} / {report.messageCountInWindow}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-zinc-600">
                  Unmatched flags
                </dt>
                <dd className="mt-1 font-mono text-zinc-200">
                  {report.unmatchedFlagCount}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-zinc-600">
                  Window
                </dt>
                <dd className="mt-1 text-zinc-300">
                  {formatWhen(report.windowStartIso)} → {formatWhen(report.windowEndIso)}
                </dd>
              </div>
            </dl>
            {report.archiveUpdatedAtIso ? (
              <p className="mt-3 text-xs text-zinc-500">
                Archive data through {formatWhen(report.archiveUpdatedAtIso)}.
              </p>
            ) : null}
          </section>

          {report.flaggedWriters.length === 0 ? (
            <p className="text-sm text-zinc-500">
              No flagged writers parsed from channel messages in this window. Try refreshing
              the Slack archive or check that alerts include emails or writer labels.
            </p>
          ) : (
            <ul className="flex flex-col gap-6">
              {report.flaggedWriters.map((writer) => (
                <li
                  key={writer.key}
                  className="rounded-2xl border border-zinc-800/90 bg-zinc-900/35 p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-semibold text-zinc-100">
                        {writer.encodedUserKey ? (
                          <Link
                            href={`/users/${writer.encodedUserKey}`}
                            className="hover:text-amber-200/90"
                          >
                            {writer.displayLabel}
                          </Link>
                        ) : (
                          writer.displayLabel
                        )}
                      </h3>
                      <p className="mt-1 text-sm text-zinc-500">
                        {writer.flagCount} alert{writer.flagCount === 1 ? "" : "s"}
                        {writer.latestFlagIso
                          ? ` · latest ${formatWhen(writer.latestFlagIso)}`
                          : ""}
                        {writer.email ? ` · ${writer.email}` : ""}
                        {!writer.matchedInUsersJson ? " · not in users.json" : ""}
                      </p>
                    </div>
                    <p className="font-mono text-sm text-zinc-300">
                      {writer.taskCountLast7Days} task
                      {writer.taskCountLast7Days === 1 ? "" : "s"} (7d)
                    </p>
                  </div>

                  {writer.flagEvents.length > 0 ? (
                    <div className="mt-4">
                      <p className="font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.18em] text-zinc-600">
                        Slack alerts
                      </p>
                      <ul className="mt-2 flex flex-col gap-2">
                        {writer.flagEvents.slice(0, 5).map((ev) => (
                          <li
                            key={`${writer.key}-${ev.tsIso}`}
                            className="rounded-lg border border-zinc-800/80 bg-zinc-950/50 px-3 py-2 text-sm text-zinc-400"
                          >
                            <span className="text-xs text-zinc-600">
                              {formatWhen(ev.tsIso)}
                            </span>
                            <p className="mt-1 text-zinc-300">{ev.textExcerpt}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {writer.tasksLast7Days.length > 0 ? (
                    <div className="mt-4 overflow-x-auto">
                      <p className="font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.18em] text-zinc-600">
                        Tasks (past {report.windowDays} days)
                      </p>
                      <table className="mt-2 w-full min-w-[520px] text-left text-sm">
                        <thead>
                          <tr className="border-b border-zinc-800 text-xs uppercase tracking-wide text-zinc-600">
                            <th className="py-2 pr-3">Created</th>
                            <th className="py-2 pr-3">Project</th>
                            <th className="py-2 pr-3">Env</th>
                            <th className="py-2 pr-3">Lifecycle</th>
                            <th className="py-2 pr-3">Score</th>
                          </tr>
                        </thead>
                        <tbody>
                          {writer.tasksLast7Days.map((task) => (
                            <tr
                              key={task.id}
                              className="border-b border-zinc-800/60 text-zinc-300"
                            >
                              <td className="py-2 pr-3 whitespace-nowrap text-xs text-zinc-500">
                                {formatWhen(task.sourceCreatedIso ?? task.createdAtIso)}
                              </td>
                              <td className="py-2 pr-3">{task.projectKey || "—"}</td>
                              <td className="py-2 pr-3">{task.envLabel}</td>
                              <td className="py-2 pr-3">{task.lifecycleLabel}</td>
                              <td className={`py-2 pr-3 ${scorePill(task.score)}`}>
                                {task.score ?? "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="mt-4 text-sm text-zinc-500">
                      No imported tasks in the past {report.windowDays} days for this writer.
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  );
}
