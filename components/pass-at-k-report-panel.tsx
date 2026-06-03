"use client";

import Link from "next/link";
import {
  formatPassAtKPercent,
  passAtKScoreTextClass,
} from "@/lib/pass-at-k-from-extra";
import type { PassAtKReport } from "@/lib/pass-at-k-report-types";
import { getProjectFilterShortLabel } from "@/lib/task-project";

function lifecyclePill(status: string | null): string {
  const s = status?.trim().toLowerCase() ?? "";
  if (s === "production") {
    return "rounded border border-emerald-800/50 bg-emerald-950/30 px-1.5 py-0.5 text-[11px] text-emerald-300/90";
  }
  return "rounded border border-zinc-700/80 bg-zinc-900/80 px-1.5 py-0.5 text-[11px] text-zinc-400";
}

export function PassAtKReportPanel(props: { report: PassAtKReport }) {
  const { report } = props;
  const projectLabel = getProjectFilterShortLabel(report.projectFilter);

  return (
    <div className="flex flex-col gap-8">
      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
        <h2 className="text-lg font-semibold text-zinc-100">Summary</h2>
        {report.projectFilter !== "all" ? (
          <p className="mt-1 text-sm text-amber-200/80">Project: {projectLabel}</p>
        ) : null}
        {report.lifecycleFilter === "production" ? (
          <p className="mt-1 text-sm text-emerald-300/80">Lifecycle: production only</p>
        ) : null}
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">Prompts</dt>
            <dd className="mt-1 font-mono text-zinc-200">{report.aggregate.totalPrompts}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">With pass@k</dt>
            <dd className="mt-1 font-mono text-zinc-200">{report.aggregate.withPassAtK}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">Avg pass@k</dt>
            <dd className={`mt-1 font-mono ${passAtKScoreTextClass(report.aggregate.avgPassAtK)}`}>
              {formatPassAtKPercent(report.aggregate.avgPassAtK)}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">
              Production avg
            </dt>
            <dd
              className={`mt-1 font-mono ${passAtKScoreTextClass(report.aggregate.avgPassAtKProduction)}`}
            >
              {formatPassAtKPercent(report.aggregate.avgPassAtKProduction)}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-zinc-500">
          {report.missingFetchCount > 0 ? (
            <>
              {report.missingFetchCount} prompt
              {report.missingFetchCount === 1 ? "" : "s"} missing pass@k — run{" "}
              <code className="text-zinc-400">npm run fleet:pass-at-k</code> with{" "}
              <code className="text-zinc-400">--sync-db</code>.
            </>
          ) : (
            <>All prompts in scope have pass@k attached.</>
          )}
          {report.lastFetchedAtIso ? (
            <>
              {" "}
              Last Fleet fetch:{" "}
              {new Date(report.lastFetchedAtIso).toLocaleString()}
            </>
          ) : null}
        </p>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
        <h2 className="text-lg font-semibold text-zinc-100">Prompts by pass@k</h2>
        <p className="mt-1 text-sm text-zinc-500">
          {report.entries.length} in scope · sorted by score (lowest first — lower is better)
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-600">
                <th className="pb-2 pr-3 font-medium">Pass@k</th>
                <th className="pb-2 pr-3 font-medium">Task</th>
                <th className="pb-2 pr-3 font-medium">Lifecycle</th>
                <th className="pb-2 pr-3 font-medium">Rubric</th>
                <th className="pb-2 pr-3 font-medium">Sessions</th>
                <th className="pb-2 pr-3 font-medium">Env</th>
                <th className="pb-2 font-medium">Preview</th>
              </tr>
            </thead>
            <tbody>
              {report.entries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-zinc-500">
                    No prompts match the current filters.
                  </td>
                </tr>
              ) : (
                report.entries.map((row) => (
                  <tr key={row.promptId} className="border-b border-zinc-800/60 align-top">
                    <td className={`py-2.5 pr-3 font-mono font-medium ${passAtKScoreTextClass(row.passAtKScore)}`}>
                      {formatPassAtKPercent(row.passAtKScore)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <Link
                        href={`/explore/${row.promptId}`}
                        className="font-mono text-xs text-amber-200/90 hover:underline"
                      >
                        {row.sourceKey ?? row.sourceId ?? row.promptId.slice(0, 8)}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-3">
                      {row.lifecycleStatus ? (
                        <span className={lifecyclePill(row.lifecycleStatus)}>
                          {row.lifecycleStatus}
                        </span>
                      ) : (
                        <span className="text-zinc-600">—</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-xs text-zinc-400">
                      {row.rubricScore ?? "—"}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-xs text-zinc-400">
                      {row.runStats ? (
                        <>
                          {row.runStats.passedCount}/{row.runStats.sessionCount}
                          <span className="text-zinc-600">
                            {" "}
                            ({row.runStats.failedCount} fail)
                          </span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-xs text-zinc-500">
                      {row.envKey ?? "—"}
                    </td>
                    <td className="py-2.5 text-xs text-zinc-500">{row.bodyPreview}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
