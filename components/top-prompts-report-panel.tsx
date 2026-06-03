"use client";

import Link from "next/link";
import { useState } from "react";
import { FeedbackPromptQualityRatingPill } from "@/components/feedback-prompt-quality-rating-pill";
import { TopPromptsScopeFilters } from "@/components/top-prompts-scope-filters";
import {
  formatPassAtKPercent,
  passAtKScoreTextClass,
} from "@/lib/pass-at-k-from-extra";
import { openTopPromptsReportPdf } from "@/lib/top-prompts-report-pdf";
import {
  TOP_PROMPTS_MAX_ENTRIES,
  type TopPromptsReport,
} from "@/lib/top-prompts-report-types";
import type { EnvFilter } from "@/lib/task-environment";
import type { ProjectFilter } from "@/lib/task-project";

function rubricPillClass(score: TopPromptsReport["entries"][number]["aiScore"]): string {
  if (score === "EXCELLENT") {
    return "rounded-full border border-emerald-800/70 bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-emerald-300/95";
  }
  return "rounded-full border border-zinc-700/80 bg-zinc-900/80 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400";
}

export function TopPromptsReportPanel(props: {
  report: TopPromptsReport;
  projectOptions: ProjectFilter[];
  envOptions: EnvFilter[];
  scopeReady: boolean;
}) {
  const { report, scopeReady } = props;
  const { diagnostics } = report;
  const [pdfError, setPdfError] = useState<string | null>(null);

  const canExportPdf = scopeReady && report.entries.length > 0;

  function exportPdfReport() {
    if (!canExportPdf) return;
    setPdfError(null);
    try {
      openTopPromptsReportPdf({ report });
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : "Could not open PDF export.",
      );
    }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-5 py-10">
      <header className="border-b border-zinc-800/80 pb-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
            <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
              Reports / Top prompts
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
              Top prompts
            </h1>
            <p className="mt-3 max-w-3xl text-zinc-400">
              Up to {TOP_PROMPTS_MAX_ENTRIES} production tasks ranked by{" "}
              <strong className="font-medium text-zinc-200">pass@k</strong> under 50% (lower is better), then{" "}
              <strong className="font-medium text-zinc-200">Excellent</strong> rubric score, then QA{" "}
              <strong className="font-medium text-zinc-200">Top 10%</strong>. Tasks with pass@k and
              Excellent rubric qualify without QA Top 10%; other paths need Excellent + Top 10% or
              pass@k alone to fill remaining slots.
            </p>
            <p className="mt-3 text-sm">
              <Link
                href="/reports"
                className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
              >
                ← All reports
              </Link>
            </p>
          </div>
          <button
            type="button"
            onClick={exportPdfReport}
            disabled={!canExportPdf}
            title={
              canExportPdf
                ? "Open print dialog — choose Save as PDF"
                : "Select a scope with at least one matching top prompt"
            }
            className="shrink-0 rounded-lg border border-zinc-600 bg-zinc-900/80 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Export PDF
          </button>
        </div>
        {pdfError ? (
          <p className="mt-3 rounded-lg border border-rose-900/50 bg-rose-950/20 px-3 py-2 text-sm text-rose-200/90">
            {pdfError}
          </p>
        ) : null}
      </header>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">Scope</h2>
        <div className="mt-3">
          <TopPromptsScopeFilters
            projectFilter={report.projectFilter}
            projectOptions={props.projectOptions}
            envFilter={report.envFilter}
            envOptions={props.envOptions}
          />
        </div>
        {scopeReady ? (
          <p className="mt-3 text-sm text-zinc-500">
            Showing <span className="text-zinc-300">{report.projectLabel}</span> ·{" "}
            <span className="text-zinc-300">{report.envLabel}</span>
          </p>
        ) : null}
      </section>

      {!scopeReady ? (
        <section className="rounded-2xl border border-amber-800/50 bg-amber-950/20 p-5 text-sm text-amber-100/90">
          <p className="font-medium">Choose a project and environment</p>
          <p className="mt-2 text-amber-100/80">
            Import prompts and feedback for that scope, then return here. Both filters are required.
          </p>
        </section>
      ) : report.entries.length === 0 ? (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5 text-sm text-zinc-400">
          <p className="font-medium text-zinc-200">No matching top prompts in this scope</p>
          <p className="mt-2">
            Eligible production tasks need pass@k + Excellent, Excellent + QA Top 10% on the same{" "}
            <code className="text-zinc-500">task_key</code>, or pass@k alone to fill slots.
          </p>
          <ul className="mt-4 list-inside list-disc space-y-1 text-zinc-500">
            <li>Production in scope: {diagnostics.productionInScopeCount}</li>
            <li>Production + Excellent: {diagnostics.productionExcellentCount}</li>
            <li>QA Top 10% feedback (unique tasks): {diagnostics.top10FeedbackInScopeCount}</li>
            <li>Eligible (before limit): {diagnostics.eligibleCount}</li>
            <li>Eligible pass@k + Excellent (QA waived): {diagnostics.eligiblePassAtKAndExcellentCount}</li>
            <li>Eligible with pass@k: {diagnostics.matchedWithPassAtKCount}</li>
          </ul>
        </section>
      ) : (
        <ol className="flex flex-col gap-6">
          {report.entries.map((entry) => (
            <li
              key={entry.promptId}
              className="rounded-2xl border border-zinc-800/90 bg-zinc-950/40 p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800/70 pb-4">
                <div>
                  <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.2em] text-zinc-600">
                    #{entry.rank}
                  </p>
                  {entry.taskKey ? (
                    <p className="mt-1 font-[family-name:var(--font-mono)] text-sm text-zinc-400">
                      {entry.taskKey}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {entry.aiScore ? (
                    <span className={rubricPillClass(entry.aiScore)}>{entry.aiScore}</span>
                  ) : (
                    <span className={rubricPillClass(null)}>Unscored</span>
                  )}
                  {entry.qaRating ? (
                    <FeedbackPromptQualityRatingPill rating={entry.qaRating} />
                  ) : null}
                </div>
              </div>

              <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-xs uppercase tracking-wider text-zinc-600">Task writer</dt>
                  <dd className="mt-1 text-zinc-200">
                    {entry.writerProfileHref ? (
                      <Link
                        href={entry.writerProfileHref}
                        className="text-amber-200/90 hover:text-amber-100 hover:underline"
                      >
                        {entry.writerLabel}
                      </Link>
                    ) : (
                      entry.writerLabel
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-zinc-600">QA reviewer</dt>
                  <dd className="mt-1 text-zinc-200">{entry.reviewerLabel ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-zinc-600">Pass@k</dt>
                  <dd
                    className={`mt-1 font-mono text-sm ${passAtKScoreTextClass(entry.passAtKScore)}`}
                    title="1 − Fleet pass rate; lower is better"
                  >
                    {formatPassAtKPercent(entry.passAtKScore)}
                  </dd>
                </div>
              </dl>

              <div className="mt-5">
                <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
                  Prompt
                </h3>
                <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-black/30 px-4 py-3 text-[13px] leading-relaxed text-zinc-200">
                  {entry.promptBody}
                </pre>
              </div>

              <div className="mt-5">
                <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-500/90">
                  Why this prompt scores well
                </h3>
                {entry.aiRationale ? (
                  <p className="mt-2 text-sm leading-relaxed text-zinc-300">{entry.aiRationale}</p>
                ) : (
                  <p className="mt-2 text-sm text-zinc-500">
                    No rubric rationale stored yet. Run analysis on this task from the prompt
                    library if you need the model&apos;s write-up.
                  </p>
                )}
              </div>

              {entry.feedbackBody ? (
                <div className="mt-5 border-t border-zinc-800/60 pt-4">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
                    QA feedback
                  </h3>
                  <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-black/30 px-4 py-3 text-[13px] leading-relaxed text-zinc-300">
                    {entry.feedbackBody}
                  </pre>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      )}

      {scopeReady && report.entries.length > 0 ? (
        <p className="text-xs text-zinc-600">
          Showing {report.entries.length} of {diagnostics.eligibleCount} eligible
          in scope (cap {TOP_PROMPTS_MAX_ENTRIES}).{" "}
          {report.entries.filter((e) => e.passAtKScore != null).length} of{" "}
          {report.entries.length} shown have pass@k.
        </p>
      ) : null}
    </div>
  );
}
