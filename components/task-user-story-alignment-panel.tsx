"use client";

import { useMemo, useState } from "react";
import { TaskUserStoryAlignmentDetailModal } from "@/components/task-user-story-alignment-detail-modal";
import type {
  TaskUserStoryAlignmentReport,
  TaskUserStoryAlignmentRow,
  TaskUserStoryAlignmentVerdict,
} from "@/lib/task-user-story-alignment-types";
import { isMisalignedVerdict } from "@/lib/task-user-story-alignment-heuristic";

const LLM_VERDICT_FILTERS: TaskUserStoryAlignmentVerdict[] = [
  "strong",
  "partial",
  "weak",
  "contradicts",
];

type Props = {
  initialReport: TaskUserStoryAlignmentReport;
  project: string;
  minCoverage: number;
};

function alignmentClass(alignment: string | undefined): string {
  if (alignment === "strong") return "text-emerald-300";
  if (alignment === "partial") return "text-amber-300";
  if (alignment === "weak" || alignment === "contradicts") return "text-rose-300";
  return "text-zinc-500";
}

function alignmentLabel(alignment: string | undefined): string {
  if (!alignment) return "Not reviewed";
  if (alignment === "contradicts") return "Contradicts story";
  return alignment.charAt(0).toUpperCase() + alignment.slice(1);
}

export function TaskUserStoryAlignmentPanel({
  initialReport,
  project,
  minCoverage,
}: Props) {
  const [report, setReport] = useState(initialReport);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onlyHeuristicFlags, setOnlyHeuristicFlags] = useState(true);
  const [selectedRow, setSelectedRow] = useState<TaskUserStoryAlignmentRow | null>(null);
  const [activeVerdictFilters, setActiveVerdictFilters] = useState<
    Set<TaskUserStoryAlignmentVerdict>
  >(new Set());

  async function runLlmReview(): Promise<void> {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/special-projects/task-user-story-alignment/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project,
          minCoverage,
          onlyHeuristicFlags,
        }),
      });
      const data = (await res.json()) as { report?: TaskUserStoryAlignmentReport; error?: string };
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "LLM review failed");
        return;
      }
      if (data.report) setReport(data.report);
    } catch {
      setError("Request failed");
    } finally {
      setRunning(false);
    }
  }

  const hasLlmResults = report.summary.llmReviewedCount > 0;

  const verdictCounts = useMemo(() => {
    const counts: Record<TaskUserStoryAlignmentVerdict, number> = {
      strong: 0,
      partial: 0,
      weak: 0,
      contradicts: 0,
    };
    for (const row of report.rows) {
      if (row.llm) counts[row.llm.alignment] += 1;
    }
    return counts;
  }, [report.rows]);

  function rowMatchesVerdictFilter(row: TaskUserStoryAlignmentRow): boolean {
    if (activeVerdictFilters.size === 0) return true;
    if (!row.llm) return false;
    return activeVerdictFilters.has(row.llm.alignment);
  }

  function toggleVerdictFilter(verdict: TaskUserStoryAlignmentVerdict): void {
    setActiveVerdictFilters((prev) => {
      const next = new Set(prev);
      if (next.has(verdict)) next.delete(verdict);
      else next.add(verdict);
      return next;
    });
  }

  const reviewedRows = report.rows.filter((row) => row.llm && rowMatchesVerdictFilter(row));
  const misalignedRows = reviewedRows.filter((row) => isMisalignedVerdict(row.llm?.alignment));
  const heuristicRows =
    hasLlmResults && activeVerdictFilters.size > 0
      ? report.rows.filter(rowMatchesVerdictFilter)
      : report.rows;

  return (
    <div className="flex flex-col gap-6">
      <TaskUserStoryAlignmentDetailModal
        row={selectedRow}
        onClose={() => setSelectedRow(null)}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Production tasks in scope" value={report.summary.scopedTaskCount} />
        <StatCard label="With user story" value={report.summary.withUserStoryCount} />
        <StatCard label="Heuristic flags" value={report.summary.heuristicFlagCount} />
        <StatCard label="LLM misaligned" value={report.summary.misalignedCount} />
      </div>
      {report.envBreakdown.length > 0 ? (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5">
          <h2 className="text-lg font-semibold text-zinc-100">By environment</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Production tasks in {report.projectLabel}, grouped by environment.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-[0.14em] text-zinc-500">
                <tr>
                  <th className="px-3 py-2">Environment</th>
                  <th className="px-3 py-2">Tasks</th>
                  <th className="px-3 py-2">With story</th>
                  <th className="px-3 py-2">Missing story</th>
                  <th className="px-3 py-2">Heuristic flags</th>
                  <th className="px-3 py-2">LLM reviewed</th>
                  <th className="px-3 py-2">Misaligned</th>
                </tr>
              </thead>
              <tbody>
                {report.envBreakdown.map((row) => (
                  <tr
                    key={row.envKey ?? "__none__"}
                    className="border-t border-zinc-800/80 text-zinc-300"
                  >
                    <td className="px-3 py-2">{row.envLabel}</td>
                    <td className="px-3 py-2">{row.scopedTaskCount}</td>
                    <td className="px-3 py-2">{row.withUserStoryCount}</td>
                    <td className="px-3 py-2">{row.missingUserStoryCount}</td>
                    <td className="px-3 py-2">{row.heuristicFlagCount}</td>
                    <td className="px-3 py-2">{row.llmReviewedCount}</td>
                    <td className="px-3 py-2">
                      {row.misalignedCount > 0 ? (
                        <span className="text-rose-300">{row.misalignedCount}</span>
                      ) : (
                        <span className="text-zinc-600">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {report.summary.scopeDiagnostics.excludedNonProductionCount > 0 ? (
        <p className="text-sm text-zinc-500">
          Excluded {report.summary.scopeDiagnostics.excludedNonProductionCount} non-production
          task
          {report.summary.scopeDiagnostics.excludedNonProductionCount === 1 ? "" : "s"} in this
          project.
          {report.summary.scopeDiagnostics.tryoutsExcludedCount > 0
            ? ` Also excluded ${report.summary.scopeDiagnostics.tryoutsExcludedCount} tryouts import task(s).`
            : ""}
        </p>
      ) : null}

      <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">LLM alignment review</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Compares each task prompt against its user story and labels alignment as strong,
              partial, weak, or contradicts.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm text-zinc-300">
              <input
                type="checkbox"
                checked={onlyHeuristicFlags}
                onChange={(event) => setOnlyHeuristicFlags(event.target.checked)}
              />
              Review heuristic flags only
            </label>
            <button
              type="button"
              onClick={runLlmReview}
              disabled={running || report.summary.withUserStoryCount === 0}
              className="rounded-full border border-sky-800/60 bg-sky-950/30 px-5 py-2.5 text-sm font-medium text-sky-200/90 transition hover:border-sky-600/70 hover:bg-sky-900/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {running ? "Reviewing…" : "Run LLM alignment review"}
            </button>
          </div>
        </div>
        {error ? (
          <p className="mt-4 rounded-lg border border-rose-900/60 bg-rose-950/20 px-3 py-2 text-sm text-rose-200/90">
            {error}
          </p>
        ) : null}
      </div>

      {hasLlmResults ? (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-zinc-100">Filter by LLM alignment</h2>
              <p className="mt-1 text-sm text-zinc-400">
                Show tasks matching one or more alignment verdicts. Applies to reviewed tasks and
                the heuristic table.
              </p>
            </div>
            {activeVerdictFilters.size > 0 ? (
              <button
                type="button"
                onClick={() => setActiveVerdictFilters(new Set())}
                className="self-start rounded-full border border-zinc-700 px-4 py-1.5 text-sm text-zinc-300 transition hover:border-zinc-600 hover:bg-zinc-900"
              >
                Clear filters
              </button>
            ) : null}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {LLM_VERDICT_FILTERS.map((verdict) => {
              const active = activeVerdictFilters.has(verdict);
              return (
                <button
                  key={verdict}
                  type="button"
                  onClick={() => toggleVerdictFilter(verdict)}
                  className={`rounded-full border px-4 py-1.5 text-sm transition ${
                    active
                      ? "border-amber-700/70 bg-amber-950/40 text-amber-100"
                      : "border-zinc-700 text-zinc-400 hover:border-zinc-600 hover:bg-zinc-900 hover:text-zinc-200"
                  }`}
                >
                  <span className={alignmentClass(verdict)}>{alignmentLabel(verdict)}</span>
                  <span className="ml-2 text-zinc-500">{verdictCounts[verdict]}</span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {reviewedRows.length > 0 ? (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5">
          <h2 className="text-lg font-semibold text-zinc-100">LLM-reviewed tasks</h2>
          <p className="mt-1 text-sm text-zinc-400">
            {reviewedRows.length} shown
            {activeVerdictFilters.size > 0 ? ` (filtered from ${report.summary.llmReviewedCount})` : ""}
            {misalignedRows.length > 0
              ? ` · ${misalignedRows.length} misaligned`
              : " · no misalignment flagged"}
          </p>
          <div className="mt-4 space-y-4">
            {reviewedRows.map((row) => (
              <article
                key={row.promptId}
                className="rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-4"
              >
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <TaskLink row={row} onSelect={setSelectedRow} />
                  <span className="text-zinc-600">·</span>
                  <span className="text-zinc-400">{row.envLabel}</span>
                  <span className="text-zinc-600">·</span>
                  <span className="text-zinc-400">{row.authorLabel}</span>
                  <span className="text-zinc-600">·</span>
                  <span className={alignmentClass(row.llm?.alignment)}>
                    {alignmentLabel(row.llm?.alignment)}
                  </span>
                </div>
                {row.llm?.rationale ? (
                  <p className="mt-2 text-sm text-zinc-300">{row.llm.rationale}</p>
                ) : null}
                {row.llm?.missingFromPrompt && row.llm.missingFromPrompt.length > 0 ? (
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-200/90">
                    {row.llm.missingFromPrompt.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : null}
                {row.llm?.unsupportedInPrompt && row.llm.unsupportedInPrompt.length > 0 ? (
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-rose-200/90">
                    {row.llm.unsupportedInPrompt.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : null}
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <PreviewBlock title="User story" text={row.userStoryPreview ?? ""} />
                  <PreviewBlock title="Prompt" text={row.promptPreview} />
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5">
        <h2 className="text-lg font-semibold text-zinc-100">Heuristic candidates</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Sorted by lowest user-story keyword coverage. Flags tasks below {report.minKeywordCoveragePercent}%
          coverage or very low lexical overlap.
          {hasLlmResults && activeVerdictFilters.size > 0
            ? ` Showing ${heuristicRows.length} task${heuristicRows.length === 1 ? "" : "s"} matching the LLM filter.`
            : ""}
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.14em] text-zinc-500">
              <tr>
                <th className="px-3 py-2">Task</th>
                <th className="px-3 py-2">Environment</th>
                <th className="px-3 py-2">Author</th>
                <th className="px-3 py-2">Coverage</th>
                <th className="px-3 py-2">Overlap</th>
                {hasLlmResults ? <th className="px-3 py-2">LLM alignment</th> : null}
                <th className="px-3 py-2">Flag</th>
              </tr>
            </thead>
            <tbody>
              {heuristicRows.map((row) => (
                <tr
                  key={row.promptId}
                  className="border-t border-zinc-800/80 text-zinc-300 transition hover:bg-zinc-900/40"
                >
                  <td className="px-3 py-2 font-[family-name:var(--font-mono)] text-xs">
                    <TaskLink row={row} onSelect={setSelectedRow} />
                  </td>
                  <td className="px-3 py-2">{row.envLabel}</td>
                  <td className="px-3 py-2">{row.authorLabel}</td>
                  <td className="px-3 py-2">{row.keywordCoveragePercent}%</td>
                  <td className="px-3 py-2">{row.lexicalOverlapPercent}%</td>
                  {hasLlmResults ? (
                    <td className={`px-3 py-2 ${alignmentClass(row.llm?.alignment)}`}>
                      {row.llm ? alignmentLabel(row.llm.alignment) : "—"}
                    </td>
                  ) : null}
                  <td className="px-3 py-2">
                    {row.heuristicFlag ? (
                      <span className="text-amber-300">Review</span>
                    ) : (
                      <span className="text-zinc-600">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {heuristicRows.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-500">No tasks match the selected LLM alignment filters.</p>
          ) : null}
        </div>
      </section>

      {reviewedRows.length === 0 && hasLlmResults && activeVerdictFilters.size > 0 ? (
        <p className="text-sm text-zinc-500">No LLM-reviewed tasks match the selected alignment filters.</p>
      ) : null}

      {report.missingStory.length > 0 ? (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5">
          <h2 className="text-lg font-semibold text-zinc-100">Missing user story</h2>
          <p className="mt-1 text-sm text-zinc-400">
            {report.missingStory.length} production task
            {report.missingStory.length === 1 ? "" : "s"} in scope without a resolved user story.
          </p>
          <ul className="mt-3 space-y-1 text-sm text-zinc-500">
            {report.missingStory.slice(0, 20).map((row) => (
              <li key={row.promptId}>
                <TaskLink row={row} onSelect={setSelectedRow} /> · {row.envLabel} ·{" "}
                {row.authorLabel}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function TaskLink({
  row,
  onSelect,
}: {
  row: TaskUserStoryAlignmentRow;
  onSelect: (row: TaskUserStoryAlignmentRow) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(row)}
      className="font-[family-name:var(--font-mono)] text-left text-xs font-medium text-amber-200/90 underline-offset-2 transition hover:text-amber-100 hover:underline"
    >
      {row.sourceKey ?? row.promptId}
    </button>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 px-4 py-3">
      <p className="text-xs uppercase tracking-[0.14em] text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-zinc-100">{value}</p>
    </div>
  );
}

function PreviewBlock({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-[0.14em] text-zinc-500">{title}</p>
      <pre className="mt-1 whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-400">
        {text}
      </pre>
    </div>
  );
}
