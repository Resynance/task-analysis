"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FeedbackPromptQualityRatingPill } from "@/components/feedback-prompt-quality-rating-pill";
import type {
  NewUsersFeedbackCoachingEvidence,
  NewUsersFeedbackCoachingReport,
  NewUsersFeedbackReviewerEvidence,
} from "@/lib/new-users-feedback-coaching";
import type {
  NewUsersFeedbackItem,
  NewUsersFeedbackReport,
  NewUsersFeedbackReviewerRow,
} from "@/lib/new-users-feedback-report-types";
import { newUsersReportProjectLabel } from "@/lib/new-users-report-types";
import { requestOpenRouterCreditsRefresh } from "@/lib/openrouter-credits-refresh";

function qaOutcomePill(outcome: NewUsersFeedbackItem["qaOutcome"]): string {
  switch (outcome) {
    case "approved":
      return "rounded-full border border-emerald-800/70 bg-emerald-950/50 px-2 py-0.5 text-[11px] font-medium text-emerald-300/95";
    case "rejected":
      return "rounded-full border border-rose-900/60 bg-rose-950/40 px-2 py-0.5 text-[11px] font-medium text-rose-300/90";
    default:
      return "rounded-full border border-zinc-700 bg-zinc-900/80 px-2 py-0.5 text-[11px] font-medium text-zinc-400";
  }
}

function qaOutcomeLabel(outcome: NewUsersFeedbackItem["qaOutcome"]): string {
  switch (outcome) {
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
    default:
      return "Unknown";
  }
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString() : "—";
}

function ReviewerStatsTable({ rows }: { rows: NewUsersFeedbackReviewerRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-zinc-500">No QA reviewers in scope.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-600">
            <th className="pb-2 pr-4 font-medium">Reviewer</th>
            <th className="pb-2 pr-4 font-medium text-right">Feedback</th>
            <th className="pb-2 pr-4 font-medium text-right">Reject %</th>
            <th className="pb-2 pr-4 font-medium text-right">Writers</th>
            <th className="pb-2 pr-4 font-medium text-right">Top / Bot 10%</th>
            <th className="pb-2 font-medium text-right">Avg chars</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.reviewerKey} className="border-b border-zinc-800/60">
              <td className="py-2.5 pr-4 text-zinc-200">{row.reviewerLabel}</td>
              <td className="py-2.5 pr-4 text-right font-mono text-zinc-300">
                {row.feedbackCount}
                <span className="ml-1 text-xs text-zinc-600">
                  ({row.approved}a / {row.rejected}r / {row.unknown}u)
                </span>
              </td>
              <td className="py-2.5 pr-4 text-right font-mono text-zinc-300">
                {row.rejectionRatePercent != null
                  ? `${row.rejectionRatePercent}%`
                  : "—"}
              </td>
              <td className="py-2.5 pr-4 text-right font-mono text-zinc-300">
                {row.writersReviewed}
              </td>
              <td className="py-2.5 pr-4 text-right font-mono text-zinc-400">
                {row.top10Count} / {row.bottom10Count}
              </td>
              <td className="py-2.5 text-right font-mono text-zinc-400">
                {row.avgFeedbackChars}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EvidenceQuotes(props: {
  quotes: NewUsersFeedbackReviewerEvidence[];
  variant: "weak" | "strong";
}) {
  return (
    <ul className="mt-3 space-y-2">
      {props.quotes.map((q, i) => (
        <li
          key={`${q.sampleId}-${i}`}
          className={`rounded-lg border px-3 py-2 text-sm ${
            props.variant === "weak"
              ? "border-rose-900/40 bg-rose-950/20"
              : "border-emerald-900/40 bg-emerald-950/15"
          }`}
        >
          <p className="font-mono text-[11px] text-zinc-500">
            {q.sampleId}
            {q.taskKey ? ` · ${q.taskKey}` : ""} · {q.qaOutcome}
          </p>
          <p className="mt-1 text-zinc-300">&ldquo;{q.quote}&rdquo;</p>
          <p className="mt-1 text-xs text-zinc-500">{q.issue}</p>
        </li>
      ))}
    </ul>
  );
}

function ThemeEvidenceList(props: { items: NewUsersFeedbackCoachingEvidence[] }) {
  return (
    <ul className="mt-2 space-y-2">
      {props.items.map((ev) => (
        <li
          key={ev.sampleId}
          className="rounded-lg border border-zinc-800/90 bg-zinc-900/40 px-3 py-2 text-sm"
        >
          <p className="font-mono text-[11px] text-zinc-500">
            {ev.sampleId}
            {ev.taskKey ? ` · ${ev.taskKey}` : ""}
            {ev.reviewerLabel ? ` · ${ev.reviewerLabel}` : ""}
          </p>
          <p className="mt-1 text-zinc-300">&ldquo;{ev.quote}&rdquo;</p>
          <p className="mt-1 text-xs text-zinc-500">{ev.note}</p>
        </li>
      ))}
    </ul>
  );
}

function ReviewerHighlightList(props: {
  title: string;
  titleClass: string;
  emptyMessage: string;
  items: Array<{
    reviewerLabel: string;
    body: string;
    detail: string;
    evidenceQuotes?: NewUsersFeedbackReviewerEvidence[];
    concreteActions?: string[];
    variant: "weak" | "strong";
  }>;
}) {
  if (props.items.length === 0) {
    return (
      <div>
        <h3 className={`text-sm font-semibold uppercase tracking-wide ${props.titleClass}`}>
          {props.title}
        </h3>
        <p className="mt-2 text-sm text-zinc-500">{props.emptyMessage}</p>
      </div>
    );
  }
  return (
    <div>
      <h3 className={`text-sm font-semibold uppercase tracking-wide ${props.titleClass}`}>
        {props.title}
      </h3>
      <ul className="mt-3 space-y-4">
        {props.items.map((item) => (
          <li
            key={item.reviewerLabel}
            className="rounded-xl border border-zinc-800/90 bg-zinc-950/30 p-4"
          >
            <p className="font-medium text-zinc-100">{item.reviewerLabel}</p>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">{item.body}</p>
            <p className="mt-2 text-sm leading-relaxed text-zinc-500">{item.detail}</p>
            {item.evidenceQuotes && item.evidenceQuotes.length > 0 ? (
              <EvidenceQuotes quotes={item.evidenceQuotes} variant={item.variant} />
            ) : null}
            {item.concreteActions && item.concreteActions.length > 0 ? (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-zinc-400">
                {item.concreteActions.map((action) => (
                  <li key={action}>{action}</li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NewUsersFeedbackReportPanel(props: { report: NewUsersFeedbackReport }) {
  const { report } = props;
  const [analysis, setAnalysis] = useState<NewUsersFeedbackCoachingReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ feedbackCount: number; samplesUsed: number } | null>(
    null,
  );
  const [outcomeFilter, setOutcomeFilter] = useState<"all" | NewUsersFeedbackItem["qaOutcome"]>(
    "all",
  );
  const [groupByWriter, setGroupByWriter] = useState(true);

  useEffect(() => {
    setAnalysis(null);
    setMeta(null);
    setError(null);
  }, [report.projectFilter, report.maxJoinDays]);

  const filteredItems = useMemo(() => {
    if (outcomeFilter === "all") return report.items;
    return report.items.filter((item) => item.qaOutcome === outcomeFilter);
  }, [report.items, outcomeFilter]);

  const itemsByWriter = useMemo(() => {
    const map = new Map<string, NewUsersFeedbackItem[]>();
    for (const item of filteredItems) {
      const key = item.writerEmail.toLowerCase();
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return [...map.entries()].sort((a, b) =>
      (a[1][0]?.writerName ?? a[0]).localeCompare(b[1][0]?.writerName ?? b[0]),
    );
  }, [filteredItems]);

  async function generateAnalysis() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/reports/new-users-feedback/coaching", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxJoinDays: report.maxJoinDays,
          project:
            report.projectFilter !== "all" ? report.projectFilter : undefined,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        report?: NewUsersFeedbackCoachingReport;
        feedbackCount?: number;
        samplesUsed?: number;
      };
      if (!res.ok) {
        setError(data.error ?? "Feedback coaching analysis failed.");
        return;
      }
      if (data.report) {
        setAnalysis(data.report);
        setMeta({
          feedbackCount: data.feedbackCount ?? report.items.length,
          samplesUsed: data.samplesUsed ?? 0,
        });
      }
      requestOpenRouterCreditsRefresh();
    } catch {
      setError("Request failed.");
    } finally {
      setLoading(false);
    }
  }

  function renderFeedbackCard(item: NewUsersFeedbackItem) {
    return (
      <article
        key={item.id}
        className="rounded-xl border border-zinc-800/90 bg-zinc-950/40 p-4"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
          <span className={qaOutcomePill(item.qaOutcome)}>{qaOutcomeLabel(item.qaOutcome)}</span>
          {item.promptQualityRating ? (
            <FeedbackPromptQualityRatingPill rating={item.promptQualityRating} />
          ) : null}
          {item.lifecycleStatus ? (
            <span className="rounded border border-zinc-700/80 bg-zinc-900/80 px-1.5 py-0.5 font-mono text-[11px] text-zinc-400">
              {item.lifecycleStatus}
            </span>
          ) : null}
          {item.promptScore ? (
            <span className="font-mono text-[11px] text-zinc-500">
              Rubric: {item.promptScore}
            </span>
          ) : null}
          <span className="text-zinc-600">·</span>
          <span title={item.sourceCreatedAtIso ?? item.createdAtIso}>
            {formatDate(item.sourceCreatedAtIso ?? item.createdAtIso)}
          </span>
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          Reviewer: <span className="text-zinc-300">{item.reviewerLabel}</span>
          {item.taskKey ? (
            <>
              {" "}
              · Task{" "}
              <span className="font-mono text-zinc-400">{item.taskKey}</span>
            </>
          ) : null}
          {item.envKey ? (
            <>
              {" "}
              · <span className="font-mono text-zinc-500">{item.envKey}</span>
            </>
          ) : null}
        </p>
        {item.rejectionReasonLabel ? (
          <p className="mt-1 text-xs text-rose-300/80">
            Rejection: {item.rejectionReasonLabel}
          </p>
        ) : null}
        <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-zinc-300">
          {item.feedbackBody}
        </p>
      </article>
    );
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
            <dt className="text-xs uppercase tracking-wider text-zinc-600">
              With QA feedback
            </dt>
            <dd className="mt-1 font-mono text-zinc-200">
              {report.aggregate.writersWithFeedback}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">
              Feedback rows
            </dt>
            <dd className="mt-1 font-mono text-zinc-200">
              {report.aggregate.totalFeedback}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">Rejected</dt>
            <dd className="mt-1 font-mono text-rose-300/90">{report.aggregate.rejected}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-zinc-500">
          Join window: last {report.maxJoinDays} days · feedback on cohort writers&apos; tasks in
          any lifecycle (matched by task key). Approved {report.aggregate.approved}, unknown{" "}
          {report.aggregate.unknown}.
        </p>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
        <h2 className="text-lg font-semibold text-zinc-100">Writers</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Feedback received on their tasks (not feedback they authored as reviewers).
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-600">
                <th className="pb-2 pr-4 font-medium">Writer</th>
                <th className="pb-2 pr-4 font-medium">Joined</th>
                <th className="pb-2 pr-4 font-medium text-right">Tasks</th>
                <th className="pb-2 font-medium text-right">QA feedback</th>
              </tr>
            </thead>
            <tbody>
              {report.users.map((user) => (
                <tr key={user.email} className="border-b border-zinc-800/60">
                  <td className="py-2.5 pr-4">
                    {user.encodedUserKey ? (
                      <Link
                        href={`/users/${user.encodedUserKey}`}
                        className="text-amber-200/90 hover:underline"
                      >
                        {user.displayName}
                      </Link>
                    ) : (
                      <span className="text-zinc-200">{user.displayName}</span>
                    )}
                    <div className="text-xs text-zinc-600">{user.email}</div>
                  </td>
                  <td className="py-2.5 pr-4 text-zinc-400">
                    {user.dateJoinedLabel ?? "—"}
                    {user.daysSinceJoin != null ? (
                      <span className="text-zinc-600"> · d{user.daysSinceJoin}</span>
                    ) : null}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono text-zinc-300">
                    {user.tasksAllStatuses}
                  </td>
                  <td className="py-2.5 text-right font-mono text-zinc-300">
                    {user.feedbackReceivedCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {report.reviewerStats.reviewers.length > 0 ? (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
          <h2 className="text-lg font-semibold text-zinc-100">QA reviewers</h2>
          <p className="mt-1 text-sm text-zinc-500">
            Who reviewed new writers in scope — volume, outcomes, and prompt-quality ratings.
            Suggestions below use heuristics (≥3 feedback rows per reviewer); run coaching
            analysis for qualitative callouts.
          </p>
          <div className="mt-4">
            <ReviewerStatsTable rows={report.reviewerStats.reviewers} />
          </div>
          {report.reviewerStats.suggestedForCoaching.length > 0 ||
          report.reviewerStats.suggestedExemplary.length > 0 ? (
            <div className="mt-8 grid gap-8 lg:grid-cols-2">
              <ReviewerHighlightList
                title="Suggested for coaching (metrics)"
                titleClass="text-amber-300/90"
                variant="weak"
                emptyMessage="No reviewers met the volume threshold for coaching suggestions."
                items={report.reviewerStats.suggestedForCoaching.map((r) => {
                  const shortest = report.items
                    .filter(
                      (i) =>
                        i.reviewerLabel.trim().toLowerCase() === r.reviewerKey,
                    )
                    .sort(
                      (a, b) =>
                        a.feedbackBody.trim().length - b.feedbackBody.trim().length,
                    )[0];
                  return {
                    reviewerLabel: r.reviewerLabel,
                    variant: "weak" as const,
                    body:
                      r.rejectionRatePercent != null
                        ? `${r.feedbackCount} feedback rows · ${r.rejectionRatePercent}% rejection among classified · ${r.avgFeedbackChars} avg chars`
                        : `${r.feedbackCount} feedback rows · ${r.avgFeedbackChars} avg chars`,
                    detail:
                      "Run coaching analysis for quote-level patterns and rewrite examples.",
                    evidenceQuotes: shortest
                      ? [
                          {
                            sampleId: "data",
                            taskKey: shortest.taskKey,
                            qaOutcome: shortest.qaOutcome,
                            quote:
                              shortest.feedbackBody.trim().length > 220
                                ? `${shortest.feedbackBody.trim().slice(0, 220)}…`
                                : shortest.feedbackBody.trim(),
                            issue: "Shortest feedback excerpt in scope for this reviewer.",
                          },
                        ]
                      : undefined,
                  };
                })}
              />
              <ReviewerHighlightList
                title="Exemplary patterns (metrics)"
                titleClass="text-emerald-400/90"
                variant="strong"
                emptyMessage="No reviewers met the volume threshold for exemplary highlights."
                items={report.reviewerStats.suggestedExemplary.map((r) => {
                  const longest = report.items
                    .filter(
                      (i) =>
                        i.reviewerLabel.trim().toLowerCase() === r.reviewerKey,
                    )
                    .sort(
                      (a, b) =>
                        b.feedbackBody.trim().length - a.feedbackBody.trim().length,
                    )[0];
                  return {
                    reviewerLabel: r.reviewerLabel,
                    variant: "strong" as const,
                    body:
                      r.rejectionRatePercent != null
                        ? `${r.feedbackCount} feedback rows · ${r.rejectionRatePercent}% rejection · ${r.top10Count} Top 10% ratings`
                        : `${r.feedbackCount} feedback rows · ${r.top10Count} Top 10% ratings`,
                    detail:
                      "Run coaching analysis for detailed examples to share with the team.",
                    evidenceQuotes: longest
                      ? [
                          {
                            sampleId: "data",
                            taskKey: longest.taskKey,
                            qaOutcome: longest.qaOutcome,
                            quote:
                              longest.feedbackBody.trim().length > 220
                                ? `${longest.feedbackBody.trim().slice(0, 220)}…`
                                : longest.feedbackBody.trim(),
                            issue: "Longest feedback excerpt in scope for this reviewer.",
                          },
                        ]
                      : undefined,
                  };
                })}
              />
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="rounded-2xl border border-violet-900/40 bg-violet-950/10 p-5">
        <h2 className="text-lg font-semibold text-zinc-100">QA feedback coaching</h2>
        <p className="mt-1 text-sm text-zinc-500">
          LLM analysis of reviewer feedback patterns to strengthen how QA coaches new writers,
          including named reviewers to coach and exemplary examples.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={generateAnalysis}
            disabled={loading || report.items.length === 0}
            className="rounded-lg border border-violet-700/60 bg-violet-950/40 px-4 py-2 text-sm font-medium text-violet-100 transition hover:border-violet-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {loading ? "Analyzing…" : "Analyze feedback patterns"}
          </button>
          {report.items.length === 0 ? (
            <span className="text-sm text-zinc-500">No feedback rows to analyze.</span>
          ) : null}
        </div>
        {error ? <p className="mt-3 text-sm text-rose-300/90">{error}</p> : null}
        {analysis ? (
          <div className="mt-6 space-y-6">
            {meta ? (
              <p className="text-xs text-zinc-500">
                Based on {meta.samplesUsed} sampled feedback rows of {meta.feedbackCount} in
                scope.
              </p>
            ) : null}
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
                Overview
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-300">{analysis.overview}</p>
            </div>
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-emerald-400/90">
                Strengths
              </h3>
              <ul className="mt-3 space-y-4">
                {analysis.strengths.map((item) => (
                  <li
                    key={item.title}
                    className="rounded-xl border border-zinc-800/90 bg-zinc-950/30 p-4"
                  >
                    <p className="font-medium text-zinc-200">{item.title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-zinc-400">{item.body}</p>
                    <ThemeEvidenceList items={item.evidence} />
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-amber-300/90">
                Improvements for QA reviewers
              </h3>
              <ul className="mt-3 space-y-4">
                {analysis.improvements.map((item) => (
                  <li
                    key={item.title}
                    className="rounded-xl border border-zinc-800/90 bg-zinc-950/30 p-4"
                  >
                    <p className="font-medium text-zinc-200">{item.title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-zinc-400">{item.body}</p>
                    <ThemeEvidenceList items={item.evidence} />
                    <div className="mt-3 rounded-lg border border-amber-900/30 bg-amber-950/15 px-3 py-2">
                      <p className="text-xs font-medium uppercase tracking-wide text-amber-300/80">
                        Stronger alternative
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-zinc-300">
                        {item.strongerAlternative}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid gap-8 lg:grid-cols-2">
              <ReviewerHighlightList
                title="Reviewers to coach"
                titleClass="text-amber-300/90"
                variant="weak"
                emptyMessage="Analysis did not name specific reviewers for coaching focus."
                items={(analysis.reviewersNeedingFocus ?? []).map((r) => ({
                  reviewerLabel: r.reviewerLabel,
                  variant: "weak" as const,
                  body: r.summary,
                  detail: r.coachingFocus,
                  evidenceQuotes: r.evidenceQuotes,
                  concreteActions: r.concreteActions,
                }))}
              />
              <ReviewerHighlightList
                title="Exemplary reviewers"
                titleClass="text-emerald-400/90"
                variant="strong"
                emptyMessage="Analysis did not name exemplary reviewers."
                items={(analysis.exemplaryReviewers ?? []).map((r) => ({
                  reviewerLabel: r.reviewerLabel,
                  variant: "strong" as const,
                  body: r.summary,
                  detail: r.exemplarNote,
                  evidenceQuotes: r.evidenceQuotes,
                  concreteActions: r.concreteActions,
                }))}
              />
            </div>
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">QA feedback</h2>
            <p className="mt-1 text-sm text-zinc-500">
              {filteredItems.length} row{filteredItems.length === 1 ? "" : "s"}
              {outcomeFilter !== "all" ? ` · ${qaOutcomeLabel(outcomeFilter)} only` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2 text-zinc-400">
              Outcome
              <select
                value={outcomeFilter}
                onChange={(e) =>
                  setOutcomeFilter(e.target.value as typeof outcomeFilter)
                }
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-200"
              >
                <option value="all">All</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-zinc-400">
              <input
                type="checkbox"
                checked={groupByWriter}
                onChange={(e) => setGroupByWriter(e.target.checked)}
                className="rounded border-zinc-600"
              />
              Group by writer
            </label>
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <p className="mt-6 text-sm text-zinc-500">No feedback matches the current filters.</p>
        ) : groupByWriter ? (
          <div className="mt-6 flex flex-col gap-8">
            {itemsByWriter.map(([email, items]) => {
              const writer = items[0];
              return (
                <div key={email}>
                  <h3 className="text-sm font-semibold text-zinc-200">
                    {writer?.writerName ?? email}
                    <span className="ml-2 font-normal text-zinc-500">
                      ({items.length} feedback)
                    </span>
                  </h3>
                  <div className="mt-3 flex flex-col gap-3">
                    {items.map((item) => renderFeedbackCard(item))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-3">
            {filteredItems.map((item) => renderFeedbackCard(item))}
          </div>
        )}
      </section>
    </div>
  );
}
