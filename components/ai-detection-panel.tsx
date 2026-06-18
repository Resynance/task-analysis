"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import {
  isAiDetectionAuthorOnOffboardingDashboard,
  relevantTaskIdsFromAiDetectionRows,
  type AiDetectionOffboardingImportResult,
} from "@/lib/ai-detection-offboarding-client";
import type { AiDetectionReport, AiDetectionRisk, AiDetectionTaskRow } from "@/lib/ai-detection-types";
import { AI_DETECTION_LLM_TASK_LIMIT } from "@/lib/ai-detection-types";
import { offboardingReviewActivePath } from "@/lib/offboarding-review-dashboard-paths";
import type { SeniorReviewFlagsOffboardingPresenceSlice } from "@/lib/senior-review-flags-types";

type Props = {
  initialReport: AiDetectionReport;
  project: string;
  env: string;
  offboardingPresence: SeniorReviewFlagsOffboardingPresenceSlice;
};

type AuthorImportState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "imported" }
  | { kind: "already_on_dashboard" }
  | { kind: "not_in_users_json" }
  | { kind: "no_identity" }
  | { kind: "error"; message: string };

function riskClass(risk: AiDetectionRisk | undefined): string {
  if (risk === "high") return "text-rose-300";
  if (risk === "medium") return "text-amber-300";
  if (risk === "low") return "text-emerald-300";
  return "text-zinc-500";
}

function riskLabel(risk: AiDetectionRisk | undefined): string {
  if (!risk) return "Not reviewed";
  return risk.charAt(0).toUpperCase() + risk.slice(1);
}

type AuthorSummary = {
  authorKey: string;
  authorLabel: string;
  authorUserId: string | null;
  authorEmail: string | null;
  matchedInUsersJson: boolean;
  taskCount: number;
  reviewedCount: number;
  highRiskCount: number;
  mediumRiskCount: number;
  maxAiScore: number | null;
  topRisk: AiDetectionRisk | null;
  rows: AiDetectionTaskRow[];
};

function buildAuthorSummaries(rows: AiDetectionTaskRow[]): AuthorSummary[] {
  const grouped = new Map<string, AiDetectionTaskRow[]>();
  for (const row of rows) {
    const existing = grouped.get(row.authorKey) ?? [];
    existing.push(row);
    grouped.set(row.authorKey, existing);
  }

  return [...grouped.entries()]
    .map(([authorKey, authorRows]) => {
      const sample = authorRows[0]!;
      const reviewed = authorRows.filter((row) => row.llm);
      const scores = reviewed.map((row) => row.llm!.aiGeneratedScore);
      const maxAiScore = scores.length > 0 ? Math.max(...scores) : null;
      const topRisk = reviewed.reduce<AiDetectionRisk | null>((best, row) => {
        const risk = row.llm?.risk;
        if (!risk) return best;
        if (risk === "high") return "high";
        if (risk === "medium" && best !== "high") return "medium";
        if (risk === "low" && !best) return "low";
        return best;
      }, null);

      return {
        authorKey,
        authorLabel: sample.authorLabel,
        authorUserId: sample.authorUserId,
        authorEmail: sample.authorEmail,
        matchedInUsersJson: sample.matchedInUsersJson,
        taskCount: authorRows.length,
        reviewedCount: reviewed.length,
        highRiskCount: reviewed.filter((row) => row.llm?.risk === "high").length,
        mediumRiskCount: reviewed.filter((row) => row.llm?.risk === "medium").length,
        maxAiScore,
        topRisk,
        rows: authorRows,
      };
    });
}

function authorIsOnOffboardingDashboard(
  author: AuthorSummary,
  presence: SeniorReviewFlagsOffboardingPresenceSlice,
  importedUserIds: Set<string>,
  importState: AuthorImportState | undefined,
): boolean {
  if (
    importState?.kind === "imported" ||
    importState?.kind === "already_on_dashboard"
  ) {
    return true;
  }
  return isAiDetectionAuthorOnOffboardingDashboard({
    authorUserId: author.authorUserId,
    authorEmail: author.authorEmail,
    presence,
    importedUserIds,
  });
}

function sortAuthorSummaries(
  summaries: AuthorSummary[],
  presence: SeniorReviewFlagsOffboardingPresenceSlice,
  importedUserIds: Set<string>,
  importStateByAuthorKey: Record<string, AuthorImportState>,
): AuthorSummary[] {
  return [...summaries].sort((a, b) => {
    const onDashboardA = authorIsOnOffboardingDashboard(
      a,
      presence,
      importedUserIds,
      importStateByAuthorKey[a.authorKey],
    );
    const onDashboardB = authorIsOnOffboardingDashboard(
      b,
      presence,
      importedUserIds,
      importStateByAuthorKey[b.authorKey],
    );
    if (onDashboardA !== onDashboardB) return onDashboardA ? 1 : -1;

    const scoreA = a.maxAiScore ?? -1;
    const scoreB = b.maxAiScore ?? -1;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.authorLabel.localeCompare(b.authorLabel, undefined, { sensitivity: "base" });
  });
}

function AuthorOffboardingActions(props: {
  author: AuthorSummary;
  offboardingPresence: SeniorReviewFlagsOffboardingPresenceSlice;
  importedUserIds: Set<string>;
  importState: AuthorImportState;
  onImport: (authorKey: string, rows: AiDetectionTaskRow[]) => void;
  compact?: boolean;
}) {
  const onDashboard = isAiDetectionAuthorOnOffboardingDashboard({
    authorUserId: props.author.authorUserId,
    authorEmail: props.author.authorEmail,
    presence: props.offboardingPresence,
    importedUserIds: props.importedUserIds,
  });
  const state = props.importState;
  const dashboardHref = offboardingReviewActivePath("task_writers");
  const compact = props.compact ?? false;

  if (
    onDashboard ||
    state.kind === "already_on_dashboard" ||
    state.kind === "imported"
  ) {
    if (compact) {
      return (
        <Link href={dashboardHref} className="mt-1 block text-xs text-emerald-400/90 hover:underline">
          On offboarding dashboard
        </Link>
      );
    }
    return (
      <div className="space-y-0.5 text-xs">
        <span className="text-emerald-400/90">
          {state.kind === "imported" ? "Added to offboarding" : "On offboarding dashboard"}
        </span>
        <Link href={dashboardHref} className="block text-amber-200/80 hover:underline">
          Open task writers dashboard →
        </Link>
      </div>
    );
  }

  if (!props.author.authorUserId?.trim() && !props.author.authorEmail?.trim()) {
    return compact ? null : <p className="text-xs text-zinc-600">No Fleet id or email</p>;
  }

  if (!props.author.matchedInUsersJson) {
    return compact ? (
      <p className="mt-1 text-xs text-zinc-600">Not in users.json</p>
    ) : (
      <p className="text-xs text-zinc-600">
        Not in users.json — add via Fleet profile on the offboarding dashboard
      </p>
    );
  }

  if (state.kind === "not_in_users_json") {
    return (
      <p className={`text-xs text-amber-300/80 ${compact ? "mt-1" : ""}`}>
        Not in users.json
      </p>
    );
  }

  if (state.kind === "loading") {
    return (
      <p className={`text-xs text-zinc-500 ${compact ? "mt-1" : ""}`}>Adding to offboarding…</p>
    );
  }

  if (state.kind === "error") {
    return (
      <div className={`space-y-1 ${compact ? "mt-1" : ""}`}>
        <p className="text-xs text-rose-300/90">{state.message}</p>
        <button
          type="button"
          onClick={() => props.onImport(props.author.authorKey, props.author.rows)}
          className="rounded-md border border-zinc-700 bg-zinc-900/60 px-2 py-1 text-xs text-zinc-200 transition hover:bg-zinc-800/80"
        >
          Retry add
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => props.onImport(props.author.authorKey, props.author.rows)}
      className={`rounded-md border border-amber-800/70 bg-amber-950/40 px-2 py-1 text-xs font-medium text-amber-100/95 transition hover:bg-amber-950/55 ${
        compact ? "mt-1" : ""
      }`}
    >
      Add to offboarding dashboard
    </button>
  );
}

export function AiDetectionPanel({
  initialReport,
  project,
  env,
  offboardingPresence,
}: Props) {
  const [report, setReport] = useState(initialReport);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [riskFilter, setRiskFilter] = useState<AiDetectionRisk | "all">("all");
  const [importedUserIds, setImportedUserIds] = useState<Set<string>>(() => new Set());
  const [importStateByAuthorKey, setImportStateByAuthorKey] = useState<
    Record<string, AuthorImportState>
  >({});

  const authorSummaries = useMemo(
    () =>
      sortAuthorSummaries(
        buildAuthorSummaries(report.rows),
        offboardingPresence,
        importedUserIds,
        importStateByAuthorKey,
      ),
    [report.rows, offboardingPresence, importedUserIds, importStateByAuthorKey],
  );

  const authorByKey = useMemo(
    () => new Map(authorSummaries.map((author) => [author.authorKey, author])),
    [authorSummaries],
  );

  const offboardingAuthorCount = useMemo(() => {
    return authorSummaries.filter((author) =>
      isAiDetectionAuthorOnOffboardingDashboard({
        authorUserId: author.authorUserId,
        authorEmail: author.authorEmail,
        presence: offboardingPresence,
        importedUserIds,
      }),
    ).length;
  }, [authorSummaries, importedUserIds, offboardingPresence]);

  const importAuthorToOffboarding = useCallback(
    async (authorKey: string, authorRows: AiDetectionTaskRow[]) => {
      const sample = authorRows[0];
      if (!sample) return;

      if (
        isAiDetectionAuthorOnOffboardingDashboard({
          authorUserId: sample.authorUserId,
          authorEmail: sample.authorEmail,
          presence: offboardingPresence,
          importedUserIds,
        })
      ) {
        setImportStateByAuthorKey((prev) => ({
          ...prev,
          [authorKey]: { kind: "already_on_dashboard" },
        }));
        return;
      }

      setImportStateByAuthorKey((prev) => ({
        ...prev,
        [authorKey]: { kind: "loading" },
      }));

      try {
        const res = await fetch("/api/special-projects/ai-detection/import-offboarding", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            authorUserId: sample.authorUserId,
            authorEmail: sample.authorEmail,
            authorLabel: sample.authorLabel,
            projectLabel: report.projectLabel,
            envLabel: report.envLabel,
            windowDays: report.windowDays,
            relevantTaskIds: relevantTaskIdsFromAiDetectionRows(authorRows),
            highRiskCount: authorRows.filter((row) => row.llm?.risk === "high").length,
          }),
        });
        const data = (await res.json()) as {
          result?: AiDetectionOffboardingImportResult;
          error?: string;
        };

        if (!res.ok || !data.result) {
          throw new Error(data.error ?? "Import failed.");
        }

        const { result } = data;
        if (result.kind === "imported") {
          setImportedUserIds((prev) => {
            const next = new Set(prev);
            next.add(result.userId.toLowerCase());
            return next;
          });
          setImportStateByAuthorKey((prev) => ({
            ...prev,
            [authorKey]: { kind: "imported" },
          }));
          return;
        }
        if (result.kind === "already_on_dashboard") {
          setImportStateByAuthorKey((prev) => ({
            ...prev,
            [authorKey]: { kind: "already_on_dashboard" },
          }));
          return;
        }
        if (result.kind === "not_in_users_json") {
          setImportStateByAuthorKey((prev) => ({
            ...prev,
            [authorKey]: { kind: "not_in_users_json" },
          }));
          return;
        }
        setImportStateByAuthorKey((prev) => ({
          ...prev,
          [authorKey]: { kind: "no_identity" },
        }));
      } catch (importError) {
        setImportStateByAuthorKey((prev) => ({
          ...prev,
          [authorKey]: {
            kind: "error",
            message:
              importError instanceof Error ? importError.message : "Import failed.",
          },
        }));
      }
    },
    [importedUserIds, offboardingPresence, report],
  );

  async function runLlmReview(): Promise<void> {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/special-projects/ai-detection/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, env }),
      });
      const data = (await res.json()) as { report?: AiDetectionReport; error?: string };
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "AI detection failed");
        return;
      }
      if (data.report) setReport(data.report);
    } catch {
      setError("Request failed");
    } finally {
      setRunning(false);
    }
  }

  const filteredRows = useMemo(() => {
    if (riskFilter === "all") return report.rows;
    return report.rows.filter((row) => row.llm?.risk === riskFilter);
  }, [report.rows, riskFilter]);

  const hasLlmResults = report.summary.llmReviewedCount > 0;
  const diag = report.summary.scopeDiagnostics;
  const uniqueAuthorCount = authorSummaries.length;

  return (
    <section className="flex flex-col gap-6">
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Production tasks</h2>
            <p className="mt-2 text-sm text-zinc-400">
              {report.projectLabel} · {report.envLabel} · past {report.windowDays} days
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runLlmReview()}
            disabled={
              running ||
              report.summary.scopedTaskCount === 0 ||
              report.summary.llmPendingCount === 0
            }
            className="rounded-full border border-amber-800/60 bg-amber-950/30 px-5 py-2.5 text-sm font-medium text-amber-200/90 transition hover:border-amber-600/70 hover:bg-amber-900/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running
              ? "Running AI detection…"
              : report.summary.llmPendingCount === 0
                ? "All tasks scored"
                : `Run AI detection (${Math.min(
                    report.summary.llmPendingCount,
                    AI_DETECTION_LLM_TASK_LIMIT,
                  )} pending)`}
          </button>
        </div>

        {error ? <p className="mt-4 text-sm text-rose-300">{error}</p> : null}

        <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-zinc-500">Scoped tasks</dt>
            <dd className="mt-1 text-xl font-semibold text-zinc-100">
              {report.summary.scopedTaskCount}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500">LLM reviewed</dt>
            <dd className="mt-1 text-xl font-semibold text-zinc-100">
              {report.summary.llmReviewedCount}
            </dd>
            {report.summary.llmCachedCount > 0 ? (
              <p className="mt-1 text-xs text-zinc-500">
                {report.summary.llmCachedCount} from saved results
              </p>
            ) : null}
          </div>
          <div>
            <dt className="text-zinc-500">High risk</dt>
            <dd className="mt-1 text-xl font-semibold text-rose-300">
              {report.summary.highRiskCount}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500">Medium risk</dt>
            <dd className="mt-1 text-xl font-semibold text-amber-300">
              {report.summary.mediumRiskCount}
            </dd>
          </div>
        </dl>

        <p className="mt-4 text-xs text-zinc-500">
          Window: {new Date(report.windowStartIso).toLocaleDateString()} –{" "}
          {new Date(report.windowEndIso).toLocaleDateString()}.{" "}
          {diag.matchProjectEnvCount} project/env matches; {diag.excludedNonProductionCount}{" "}
          non-production excluded; {diag.excludedOutsideWindowCount} outside window;{" "}
          {diag.tryoutsExcludedCount} tryouts excluded.
          {report.truncated
            ? ` Showing first ${report.loadLimit} of ${diag.inWindowCount} in-window tasks.`
            : null}
          {report.resultsStoreUpdatedAtIso ? (
            <>
              {" "}
              Saved results updated{" "}
              {new Date(report.resultsStoreUpdatedAtIso).toLocaleString()}.
            </>
          ) : null}
        </p>

        <p className="mt-3 text-xs text-zinc-500">
          {offboardingAuthorCount} of {uniqueAuthorCount} author
          {uniqueAuthorCount === 1 ? "" : "s"} already on the{" "}
          <Link
            href={offboardingReviewActivePath("task_writers")}
            className="text-amber-200/80 hover:underline"
          >
            offboarding task writers dashboard
          </Link>
          .{" "}
          <a href="#ai-detection-authors" className="text-amber-200/80 hover:underline">
            Manage authors below
          </a>
          .
        </p>
      </div>

      {authorSummaries.length > 0 ? (
        <section
          id="ai-detection-authors"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5"
        >
          <h2 className="text-lg font-semibold text-zinc-100">Authors & offboarding</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Add any writer in this scope to the offboarding task writers dashboard, regardless of
            AI detection score.
          </p>

          <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-800">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-zinc-800 bg-zinc-950/80 text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Author</th>
                  <th className="px-4 py-3 font-medium">Tasks</th>
                  <th className="px-4 py-3 font-medium">Reviewed</th>
                  <th className="px-4 py-3 font-medium">Top score</th>
                  <th className="px-4 py-3 font-medium">Top risk</th>
                  <th className="px-4 py-3 font-medium">Offboarding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {authorSummaries.map((author) => (
                  <tr key={author.authorKey} className="align-top hover:bg-zinc-950/50">
                    <td className="px-4 py-3 text-zinc-200">{author.authorLabel}</td>
                    <td className="px-4 py-3 text-zinc-400">{author.taskCount}</td>
                    <td className="px-4 py-3 text-zinc-400">
                      {author.reviewedCount}/{author.taskCount}
                    </td>
                    <td className="px-4 py-3 font-mono text-zinc-200">
                      {author.maxAiScore ?? "—"}
                    </td>
                    <td className={`px-4 py-3 font-medium ${riskClass(author.topRisk ?? undefined)}`}>
                      {author.topRisk ? riskLabel(author.topRisk) : "Not reviewed"}
                    </td>
                    <td className="px-4 py-3">
                      <AuthorOffboardingActions
                        author={author}
                        offboardingPresence={offboardingPresence}
                        importedUserIds={importedUserIds}
                        importState={
                          importStateByAuthorKey[author.authorKey] ?? { kind: "idle" }
                        }
                        onImport={importAuthorToOffboarding}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {hasLlmResults ? (
        <div className="flex flex-wrap gap-2">
          {(["all", "high", "medium", "low"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setRiskFilter(value)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                riskFilter === value
                  ? "border-amber-700/70 bg-amber-950/40 text-amber-100"
                  : "border-zinc-800 text-zinc-400 hover:border-zinc-700"
              }`}
            >
              {value === "all" ? "All" : riskLabel(value)}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-zinc-500">
          {report.summary.llmPendingCount > 0
            ? `${report.summary.llmPendingCount} task${
                report.summary.llmPendingCount === 1 ? "" : "s"
              } still need AI detection. Run scores up to 48 unscored tasks per click; results are saved locally.`
            : report.summary.llmReviewedCount > 0
              ? "All scoped tasks have saved AI detection scores."
              : "Load the scoped task list above, then run AI detection to score production tasks."}
        </p>
      )}

      {filteredRows.length === 0 ? (
        <p className="text-sm text-zinc-500">No tasks match the current filters.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-zinc-800">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-zinc-800 bg-zinc-950/80 text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-4 py-3 font-medium">Author</th>
                <th className="px-4 py-3 font-medium">Env</th>
                <th className="px-4 py-3 font-medium">Created</th>
                <th className="px-4 py-3 font-medium">Prompt</th>
                <th className="px-4 py-3 font-medium">AI score</th>
                <th className="px-4 py-3 font-medium">Risk</th>
                <th className="px-4 py-3 font-medium">Rationale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {filteredRows.map((row, index) => {
                const isFirstAuthorRow =
                  filteredRows.findIndex((candidate) => candidate.authorKey === row.authorKey) ===
                  index;
                const author = authorByKey.get(row.authorKey);
                return (
                <tr key={row.promptId} className="align-top hover:bg-zinc-950/50">
                  <td className="px-4 py-3 text-zinc-200">
                    <div>{row.authorLabel}</div>
                    {isFirstAuthorRow && author ? (
                      <AuthorOffboardingActions
                        author={author}
                        offboardingPresence={offboardingPresence}
                        importedUserIds={importedUserIds}
                        importState={
                          importStateByAuthorKey[author.authorKey] ?? { kind: "idle" }
                        }
                        onImport={importAuthorToOffboarding}
                        compact
                      />
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-zinc-400">{row.envLabel}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-400">
                    {row.sourceCreatedIso
                      ? new Date(row.sourceCreatedIso).toLocaleDateString()
                      : "—"}
                  </td>
                  <td className="max-w-xs px-4 py-3 text-zinc-300">{row.promptPreview}</td>
                  <td className="px-4 py-3 font-mono text-zinc-200">
                    {row.llm ? row.llm.aiGeneratedScore : "—"}
                  </td>
                  <td className={`px-4 py-3 font-medium ${riskClass(row.llm?.risk)}`}>
                    {riskLabel(row.llm?.risk)}
                  </td>
                  <td className="max-w-md px-4 py-3 text-zinc-400">
                    {row.llm?.rationale ?? "—"}
                    {row.llm?.evidence?.length ? (
                      <ul className="mt-2 list-disc pl-4 text-xs text-zinc-500">
                        {row.llm.evidence.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : null}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
