"use client";

import Link from "next/link";
import type { NewUsersGuidelineRef } from "@/lib/new-users-themes";
import { useEffect, useMemo, useState } from "react";
import type { NewUsersTaskQualityReport } from "@/lib/new-users-themes";
import {
  newUsersReportProjectLabel,
  type NewUsersReport,
} from "@/lib/new-users-report-types";
import { openNewUsersReportPdf } from "@/lib/new-users-report-pdf";
import { requestOpenRouterCreditsRefresh } from "@/lib/openrouter-credits-refresh";

function formatLifecycleCounts(
  counts: NewUsersReport["users"][0]["lifecycleCounts"],
): string {
  return counts.map(({ key, count }) => `${key}: ${count}`).join(", ");
}

function nonProductionLifecycleCounts(
  counts: NewUsersReport["users"][0]["lifecycleCounts"],
): Array<{ key: string; count: number }> {
  return counts.filter(
    ({ key }) => key.trim().toLowerCase() !== "production",
  );
}

function RubricMixPills({ scores }: { scores: NewUsersReport["users"][0]["scores"] }) {
  if (scores.total === 0) {
    return <span className="text-zinc-600">—</span>;
  }
  return (
    <span className="flex flex-wrap gap-1.5 font-mono text-xs">
      {scores.excellent > 0 ? (
        <span
          className="rounded bg-emerald-950/50 px-1.5 py-0.5 text-emerald-300/90"
          title="Excellent"
        >
          E {scores.excellent}
        </span>
      ) : null}
      {scores.average > 0 ? (
        <span
          className="rounded bg-sky-950/50 px-1.5 py-0.5 text-sky-300/90"
          title="Average"
        >
          A {scores.average}
        </span>
      ) : null}
      {scores.poor > 0 ? (
        <span
          className="rounded bg-rose-950/50 px-1.5 py-0.5 text-rose-300/90"
          title="Poor"
        >
          P {scores.poor}
        </span>
      ) : null}
      {scores.pruned > 0 ? (
        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-400" title="Pruned">
          X {scores.pruned}
        </span>
      ) : null}
      {scores.pending > 0 ? (
        <span
          className="rounded border border-violet-800/50 bg-violet-950/25 px-1.5 py-0.5 text-violet-300/90"
          title="No rubric score yet (not the same as lifecycle / non-production)"
        >
          Unscored {scores.pending}
        </span>
      ) : null}
    </span>
  );
}

function LifecyclePills({
  counts,
}: {
  counts: NewUsersReport["users"][0]["lifecycleCounts"];
}) {
  const nonProd = nonProductionLifecycleCounts(counts);
  if (nonProd.length === 0) {
    return <span className="text-xs text-zinc-600">—</span>;
  }
  return (
    <span
      className="flex flex-wrap gap-1 font-mono text-[11px]"
      title={formatLifecycleCounts(nonProd)}
    >
      {nonProd.map(({ key, count }) => (
        <span
          key={key}
          className="rounded border border-zinc-700/80 bg-zinc-900/80 px-1.5 py-0.5 text-zinc-400"
        >
          {key} {count}
        </span>
      ))}
    </span>
  );
}

type GuidelineOption = { id: string; name: string };

export function NewUsersReportPanel(props: {
  report: NewUsersReport;
  guidelines: GuidelineOption[];
  defaultGuidelineIds: string[];
  cohortGuidelineIdSet: string[];
}) {
  const [analysis, setAnalysis] = useState<NewUsersTaskQualityReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [selectedGuidelineIds, setSelectedGuidelineIds] = useState<string[]>(
    () => props.defaultGuidelineIds,
  );
  const [meta, setMeta] = useState<{
    strongTaskCount: number;
    weakTaskCount: number;
    strongSamplesUsed: number;
    weakSamplesUsed: number;
    guidelineRefs: NewUsersGuidelineRef[];
  } | null>(null);

  const { report } = props;
  const cohortGuidelineIds = useMemo(
    () => new Set(props.cohortGuidelineIdSet),
    [props.cohortGuidelineIdSet],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when cohort/project scope changes
    setSelectedGuidelineIds(props.defaultGuidelineIds);
    setAnalysis(null);
    setMeta(null);
  }, [props.defaultGuidelineIds, report.projectFilter, report.maxJoinDays]);

  const guidelineScopeLabel = useMemo(() => {
    if (selectedGuidelineIds.length === 0) return "None selected";
    if (selectedGuidelineIds.length === 1) {
      return (
        props.guidelines.find((g) => g.id === selectedGuidelineIds[0])?.name ??
        "1 rubric"
      );
    }
    return `${selectedGuidelineIds.length} rubrics`;
  }, [props.guidelines, selectedGuidelineIds]);

  function toggleGuideline(id: string) {
    setSelectedGuidelineIds((prev) => {
      const set = new Set(prev);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      return [...set].sort((a, b) => {
        const nameA = props.guidelines.find((g) => g.id === a)?.name ?? a;
        const nameB = props.guidelines.find((g) => g.id === b)?.name ?? b;
        return nameA.localeCompare(nameB);
      });
    });
  }

  function selectCohortGuidelines() {
    setSelectedGuidelineIds([...props.defaultGuidelineIds]);
  }

  const scoredTaskCount =
    report.strongTaskSamples.length + report.weakTaskSamples.length;

  async function generateAnalysis() {
    if (selectedGuidelineIds.length === 0) {
      setError("Select at least one scoring rubric to use as reference.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/reports/new-users/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxJoinDays: props.report.maxJoinDays,
          project:
            props.report.projectFilter !== "all"
              ? props.report.projectFilter
              : undefined,
          guidelineIds: selectedGuidelineIds,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        report?: NewUsersTaskQualityReport;
        strongTaskCount?: number;
        weakTaskCount?: number;
        strongSamplesUsed?: number;
        weakSamplesUsed?: number;
        guidelineRefs?: NewUsersGuidelineRef[];
      };
      if (!res.ok) {
        setError(data.error ?? "Task quality analysis failed.");
        return;
      }
      if (data.report) {
        setAnalysis(data.report);
        setMeta({
          strongTaskCount:
            data.strongTaskCount ?? props.report.strongTaskSamples.length,
          weakTaskCount: data.weakTaskCount ?? props.report.weakTaskSamples.length,
          strongSamplesUsed: data.strongSamplesUsed ?? 0,
          weakSamplesUsed: data.weakSamplesUsed ?? 0,
          guidelineRefs: data.guidelineRefs ?? [],
        });
      }
      requestOpenRouterCreditsRefresh();
    } catch {
      setError("Request failed.");
    } finally {
      setLoading(false);
    }
  }

  function exportPdfReport() {
    if (!analysis) return;
    setPdfError(null);
    try {
      openNewUsersReportPdf({
        report,
        analysis,
        guidelineNames: meta?.guidelineRefs.map((g) => g.name),
      });
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : "Could not open PDF export.",
      );
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
        <h2 className="text-lg font-semibold text-zinc-100">Cohort summary</h2>
        {report.projectFilter !== "all" ? (
          <p className="mt-1 text-sm text-amber-200/80">
            Scoped to {newUsersReportProjectLabel(report.projectFilter)}
          </p>
        ) : null}
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">Writers</dt>
            <dd className="mt-1 font-mono text-zinc-200">{report.cohortUserCount}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">Tasks (all)</dt>
            <dd className="mt-1 font-mono text-zinc-200">{report.aggregate.total}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">POOR (scored)</dt>
            <dd className="mt-1 font-mono text-rose-300/90">{report.aggregate.poor}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">POOR %</dt>
            <dd className="mt-1 font-mono text-zinc-200">
              {report.aggregate.poorPercent != null
                ? `${report.aggregate.poorPercent}%`
                : "—"}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-zinc-500">
          Join window: last {report.maxJoinDays} days
          {report.cohortSource === "fleet-export" ? (
            <>
              {" "}
              · cohort from{" "}
              <code className="text-zinc-400">{report.fleetExportRelativePath}</code> (
              {report.fleetExportMemberCount} members, {report.cohortUserCount} joined in window)
            </>
          ) : (
            <>
              {" "}
              · {report.onboardEmailCount} email
              {report.onboardEmailCount === 1 ? "" : "s"} in{" "}
              <code className="text-zinc-400">{report.onboardCsvRelativePath}</code>
              {report.cohortWithoutJoinDate > 0 ? (
                <>
                  {" "}
                  · {report.cohortWithoutJoinDate} row
                  {report.cohortWithoutJoinDate === 1 ? "" : "s"} missing join date (excluded)
                </>
              ) : null}
            </>
          )}
          . Task counts from imported prompts (author{" "}
          <code className="text-zinc-400">created_by</code>).
        </p>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
        <h2 className="text-lg font-semibold text-zinc-100">Writers</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Sorted by last name. <code className="text-zinc-400">@fleet.so</code> accounts are
          excluded. <strong className="font-medium text-zinc-400">Production</strong> matches home{" "}
          <code className="text-zinc-400">/</code> with Task status = production (count + rubric mix).{" "}
          <strong className="font-medium text-zinc-400">Rubric (all statuses)</strong> includes
          staging/draft and other lifecycles — use it when home shows 0 pending but this report still
          has <span className="text-violet-300/90">Unscored</span>. Non-prod lists other{" "}
          <code className="text-zinc-400">task_lifecycle_status</code> values.
        </p>
        {report.users.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-500">
            No writers with a join date in the last {report.maxJoinDays} days.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-zinc-800/90">
            <table className="w-full min-w-[960px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-xs uppercase tracking-wide text-zinc-500">
                  <th className="px-3 py-2 font-medium">Writer</th>
                  <th className="px-3 py-2 font-medium">Joined</th>
                  <th className="px-3 py-2 font-medium">Tasks</th>
                  <th className="px-3 py-2 font-medium">Production</th>
                  <th className="px-3 py-2 font-medium">Non-prod</th>
                  <th className="px-3 py-2 font-medium">Rubric (all statuses)</th>
                  <th className="px-3 py-2 font-medium">POOR %</th>
                </tr>
              </thead>
              <tbody className="text-zinc-300">
                {report.users.map((user) => (
                  <tr
                    key={user.email}
                    className="border-b border-zinc-800/50 align-top last:border-0"
                  >
                    <td className="max-w-[220px] px-3 py-2">
                      <div className="font-medium text-zinc-100">{user.displayName}</div>
                      <div className="mt-0.5 text-xs text-zinc-500">{user.email}</div>
                      {user.encodedUserKey ? (
                        <Link
                          href={`/users/${user.encodedUserKey}`}
                          className="mt-1 inline-block text-xs text-amber-200/80 hover:text-amber-100 hover:underline"
                        >
                          Profile →
                        </Link>
                      ) : (
                        <p className="mt-1 text-xs text-amber-300/80">No user id match</p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">
                      <div>{user.dateJoinedLabel ?? "—"}</div>
                      {user.daysSinceJoin != null ? (
                        <div className="text-zinc-600">{user.daysSinceJoin}d ago</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 font-mono text-zinc-200">
                      {user.tasksAllStatuses}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-mono text-emerald-300/85">
                        {user.tasksProduction}
                      </div>
                      {user.scoresProduction.total > 0 ? (
                        <div className="mt-1.5">
                          <RubricMixPills scores={user.scoresProduction} />
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-mono text-zinc-200">{user.tasksNonProduction}</div>
                      <LifecyclePills counts={user.lifecycleCounts} />
                    </td>
                    <td className="px-3 py-2">
                      <RubricMixPills scores={user.scores} />
                    </td>
                    <td className="px-3 py-2 font-mono text-rose-300/90">
                      {user.scores.poorPercent != null
                        ? `${user.scores.poorPercent}%`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold text-zinc-100">Task quality coaching</h2>
          <div className="flex flex-wrap items-center gap-2">
            {props.guidelines.length > 0 ? (
              <details className="group relative">
                <summary className="cursor-pointer list-none rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-200 outline-none marker:content-none focus:border-amber-700/80 [&::-webkit-details-marker]:hidden">
                  Reference rubrics{" "}
                  <span className="text-zinc-500">({guidelineScopeLabel})</span>
                </summary>
                <div className="absolute right-0 z-50 mt-1 max-h-64 w-[min(100vw-2rem,22rem)] overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-950 p-3 shadow-xl">
                  <div className="mb-2 flex justify-end gap-3">
                    {props.defaultGuidelineIds.length > 0 ? (
                      <button
                        type="button"
                        onClick={selectCohortGuidelines}
                        className="text-xs text-amber-200/90 hover:text-amber-100"
                      >
                        Cohort rubrics
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedGuidelineIds(props.guidelines.map((g) => g.id))
                      }
                      className="text-xs text-amber-200/90 hover:text-amber-100"
                    >
                      All rubrics
                    </button>
                  </div>
                  <ul className="space-y-2">
                    {props.guidelines.map((g) => (
                      <li key={g.id}>
                        <label className="flex cursor-pointer items-start gap-2 text-sm text-zinc-300">
                          <input
                            type="checkbox"
                            className="mt-0.5 rounded border-zinc-600"
                            checked={selectedGuidelineIds.includes(g.id)}
                            onChange={() => toggleGuideline(g.id)}
                          />
                          <span className="leading-snug">
                            {g.name}
                            {cohortGuidelineIds.has(g.id) ? (
                              <span className="ml-1 text-xs text-zinc-600">(in cohort)</span>
                            ) : null}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            ) : null}
            <button
              type="button"
              onClick={exportPdfReport}
              disabled={!analysis}
              title={
                analysis
                  ? "Open print dialog — choose Save as PDF"
                  : "Run task quality analysis first"
              }
              className="rounded-lg border border-zinc-600 bg-zinc-900/80 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Export PDF
            </button>
            <button
              type="button"
              onClick={generateAnalysis}
              disabled={
                loading ||
                scoredTaskCount === 0 ||
                selectedGuidelineIds.length === 0
              }
              className="rounded-lg border border-amber-800/60 bg-amber-950/30 px-4 py-2 text-sm font-medium text-amber-100/95 transition hover:border-amber-600/70 hover:bg-amber-950/50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {loading
                ? "Analyzing…"
                : analysis
                  ? "Regenerate analysis"
                  : "Analyze task quality (LLM)"}
            </button>
          </div>
        </div>
        <p className="mt-2 text-sm text-zinc-500">
          Compares {report.strongTaskSamples.length} EXCELLENT task
          {report.strongTaskSamples.length === 1 ? "" : "s"} with{" "}
          {report.weakTaskSamples.length} POOR/AVERAGE task
          {report.weakTaskSamples.length === 1 ? "" : "s"} in this cohort, using{" "}
          <Link
            href="/configuration/guidelines"
            className="text-amber-200/80 underline-offset-2 hover:text-amber-100 hover:underline"
          >
            scoring guidelines
          </Link>{" "}
          using the selected reference rubrics (defaults to rubrics in this cohort) plus
          rubric rationales and prompt excerpts. Task samples are limited to tasks scored with
          the selected rubrics.
          All data is synthetic; realistic identifiers (including payment-style fields) are
          intentional. Coaching ignores PII/safety themes. Related multi-step long-horizon
          workflows are expected; only unrelated action bundling should be flagged.
        </p>
        {error ? (
          <p className="mt-3 rounded-lg border border-rose-900/50 bg-rose-950/20 px-3 py-2 text-sm text-rose-200/90">
            {error}
          </p>
        ) : null}
        {pdfError ? (
          <p className="mt-3 rounded-lg border border-rose-900/50 bg-rose-950/20 px-3 py-2 text-sm text-rose-200/90">
            {pdfError}
          </p>
        ) : null}
        {analysis ? (
          <div className="mt-4 flex flex-col gap-6">
            <p className="text-sm leading-relaxed text-zinc-300">{analysis.overview}</p>
            {meta ? (
              <p className="text-xs text-zinc-600">
                Sampled {meta.strongSamplesUsed} of {meta.strongTaskCount} EXCELLENT and{" "}
                {meta.weakSamplesUsed} of {meta.weakTaskCount} POOR/AVERAGE tasks.
                {meta.guidelineRefs.length > 0 ? (
                  <>
                    {" "}
                    Guidelines:{" "}
                    {meta.guidelineRefs.map((g) => g.name).join(", ")}.
                  </>
                ) : null}
              </p>
            ) : null}

            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-emerald-400/90">
                What strong tasks do well
              </h3>
              <ol className="mt-3 flex flex-col gap-3">
                {analysis.strengths.map((item, idx) => (
                  <li
                    key={`strength-${item.title}`}
                    className="rounded-xl border border-emerald-900/40 bg-emerald-950/15 p-4"
                  >
                    <h4 className="font-medium text-zinc-100">
                      {idx + 1}. {item.title}
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-400">{item.body}</p>
                  </li>
                ))}
              </ol>
            </div>

            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-amber-400/90">
                How weaker tasks can improve
              </h3>
              <ol className="mt-3 flex flex-col gap-3">
                {analysis.improvements.map((item, idx) => (
                  <li
                    key={`improvement-${item.title}`}
                    className="rounded-xl border border-amber-900/35 bg-amber-950/15 p-4"
                  >
                    <h4 className="font-medium text-zinc-100">
                      {idx + 1}. {item.title}
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-400">{item.body}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        ) : scoredTaskCount === 0 ? (
          <p className="mt-4 text-sm text-zinc-500">
            No EXCELLENT, AVERAGE, or POOR scored tasks in this cohort yet.
          </p>
        ) : (
          <p className="mt-4 text-sm text-zinc-500">
            Run analysis to see what high-scoring tasks get right and concrete improvements for
            weaker submissions.
          </p>
        )}
      </section>
    </div>
  );
}
