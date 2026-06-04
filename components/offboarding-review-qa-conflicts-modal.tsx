"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  downloadOffboardingQaFeedbackConflictsPdf,
  type OffboardingQaFeedbackConflictsPdfInput,
} from "@/lib/offboarding-qa-feedback-conflicts-pdf";
import { OFFBOARDING_FLEET_COOKIE_STORAGE_KEY } from "@/lib/offboarding-review-fleet-cookie";
import type { OffboardingReviewPerson } from "@/lib/offboarding-review-shared";
import type { FleetRecentTaskTimelineEntry } from "@/lib/fleet-recent-task-timeline";
import {
  qaFeedbackConflictIssueLabel,
  type QaFeedbackConflictCase,
  type QaFeedbackConflictIssueKind,
  type QaFeedbackConflictsAnalysisResponse,
  type QaFeedbackConflictsFetchResult,
} from "@/lib/offboarding-qa-feedback-conflicts-types";

type Props = {
  user: OffboardingReviewPerson;
  hideTrigger?: boolean;
  onAnalysisComplete?: (analysis: QaFeedbackConflictsAnalysisResponse) => void;
};

export type OffboardingReviewQaConflictsModalHandle = {
  open: () => void;
};

function dateLabel(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

function issueTone(kind: QaFeedbackConflictIssueKind): string {
  switch (kind) {
    case "no_issue":
      return "border-emerald-900/60 bg-emerald-950/25 text-emerald-100/90";
    case "possible_gap":
      return "border-amber-900/60 bg-amber-950/25 text-amber-100/90";
    case "likely_conflict":
      return "border-rose-900/60 bg-rose-950/25 text-rose-100/90";
    case "unclear":
      return "border-zinc-700/80 bg-zinc-900/70 text-zinc-300";
    case "not_applicable":
      return "border-zinc-700/80 bg-zinc-900/50 text-zinc-400";
  }
}

function feedbackTone(isPositive: boolean): string {
  return isPositive
    ? "border-emerald-900/60 bg-emerald-950/20 text-emerald-100/90"
    : "border-amber-900/60 bg-amber-950/20 text-amber-100/90";
}

function TimelineEntry({ entry }: { entry: FleetRecentTaskTimelineEntry }) {
  if (entry.kind === "version") {
    return (
      <div className="rounded-lg border border-zinc-700/80 bg-zinc-900/70 p-2.5 text-xs">
        <span className="font-medium text-sky-200/90">
          Version {entry.versionNo ?? "?"}
        </span>
        <span className="ml-2 text-zinc-500">{dateLabel(entry.createdAt)}</span>
      </div>
    );
  }

  return (
    <div className={`rounded-lg border p-2.5 text-xs ${feedbackTone(entry.isPositive)}`}>
      <span className="font-medium">
        QA #{entry.id} · {entry.isPositive ? "Approved" : "Revision"}
      </span>
      {entry.createdBy ? (
        <span className="ml-2 opacity-80">{entry.createdBy}</span>
      ) : null}
      <span className="ml-2 opacity-70">{dateLabel(entry.createdAt)}</span>
      <p className="mt-1.5 whitespace-pre-wrap leading-relaxed">
        {entry.feedbackContent ?? "—"}
      </p>
    </div>
  );
}

function ConflictCaseCard({
  qaCase,
  itemAnalysis,
}: {
  qaCase: QaFeedbackConflictCase;
  itemAnalysis?: QaFeedbackConflictsAnalysisResponse["analysis"]["items"][number];
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <article className="rounded-xl border border-zinc-800/80 bg-zinc-900/40">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition hover:bg-zinc-900/70"
      >
        <div className="min-w-0">
          <p className="font-[family-name:var(--font-mono)] text-sm text-zinc-100">
            {qaCase.taskKey}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            Your feedback #{qaCase.subjectFeedbackId} · {dateLabel(qaCase.subjectCreatedAt)}
            {qaCase.hasLaterFeedback
              ? ` · ${qaCase.laterFeedback.length} later review${qaCase.laterFeedback.length === 1 ? "" : "s"}`
              : " · no later reviews"}
          </p>
          {itemAnalysis ? (
            <p
              className={`mt-2 inline-block rounded border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide ${issueTone(itemAnalysis.issueKind)}`}
            >
              {qaFeedbackConflictIssueLabel(itemAnalysis.issueKind)}
            </p>
          ) : null}
        </div>
        <span className="shrink-0 text-xs text-zinc-500">{expanded ? "Hide" : "Show"}</span>
      </button>

      {expanded ? (
        <div className="space-y-3 border-t border-zinc-800/80 px-4 py-3">
          {itemAnalysis ? (
            <p className="text-sm leading-relaxed text-zinc-300">{itemAnalysis.rationale}</p>
          ) : null}

          <div className={`rounded-lg border p-3 ${feedbackTone(qaCase.subjectIsPositive)}`}>
            <p className="text-[11px] font-medium uppercase tracking-wide opacity-80">
              Your review
            </p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed">
              {qaCase.subjectFeedbackContent ?? "—"}
            </p>
          </div>

          {qaCase.laterFeedback.length > 0 ? (
            <div className="space-y-2">
              <p className="text-[11px] uppercase tracking-wide text-zinc-500">
                Later feedback from others
              </p>
              {qaCase.laterFeedback.map((later) => (
                <div
                  key={later.feedbackId}
                  className={`rounded-lg border p-3 ${feedbackTone(later.isPositive)}`}
                >
                  <p className="text-[11px] font-medium uppercase tracking-wide opacity-80">
                    #{later.feedbackId} ·{" "}
                    {later.reviewerDisplayName ?? later.createdBy ?? "Unknown"} ·{" "}
                    {dateLabel(later.createdAt)}
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed">
                    {later.feedbackContent ?? "—"}
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          <div className="space-y-2">
            <p className="text-[11px] uppercase tracking-wide text-zinc-500">Timeline</p>
            {qaCase.timeline.map((entry) => (
              <TimelineEntry
                key={
                  entry.kind === "version"
                    ? `version-${entry.versionId}`
                    : `feedback-${entry.id}`
                }
                entry={entry}
              />
            ))}
          </div>
        </div>
      ) : null}
    </article>
  );
}

function AnalysisPanel({ analysis }: { analysis: QaFeedbackConflictsAnalysisResponse }) {
  return (
    <section className="space-y-3 rounded-xl border border-violet-900/50 bg-violet-950/15 p-4">
      <h3 className="text-sm font-semibold text-violet-100">Conflict analysis</h3>
      <p className="text-sm leading-relaxed text-zinc-200">
        {analysis.analysis.overallSummary}
      </p>
      {analysis.analysis.patterns?.length ? (
        <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-300">
          {analysis.analysis.patterns.map((pattern) => (
            <li key={pattern}>{pattern}</li>
          ))}
        </ul>
      ) : null}
      <p className="text-xs text-zinc-500">
        Model {analysis.model} · {analysis.caseCount} cases ·{" "}
        {analysis.casesWithLaterFeedback} with later reviewer feedback
      </p>
    </section>
  );
}

export const OffboardingReviewQaConflictsModal = forwardRef<
  OffboardingReviewQaConflictsModalHandle,
  Props
>(function OffboardingReviewQaConflictsModal(
  { user, hideTrigger = false, onAnalysisComplete },
  ref,
) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [cookie, setCookie] = useState("");
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [fetchResult, setFetchResult] = useState<QaFeedbackConflictsFetchResult | null>(
    null,
  );
  const [analysis, setAnalysis] = useState<QaFeedbackConflictsAnalysisResponse | null>(
    null,
  );

  const displayName = user.matchedDisplayName ?? user.csvName ?? "Reviewer";

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY);
      if (saved) setCookie(saved);
    } catch {
      /* ignore */
    }
  }, []);

  function openModal(): void {
    setError("");
    dialogRef.current?.showModal();
  }

  useImperativeHandle(ref, () => ({ open: openModal }), []);

  function closeModal(): void {
    dialogRef.current?.close();
  }

  async function loadCachedAnalysis(userId: string, email: string | null): Promise<void> {
    try {
      const params = new URLSearchParams({ userId });
      if (email) params.set("email", email);
      const res = await fetch(
        `/api/special-projects/offboarding-review/qa-feedback-conflicts/analyze?${params.toString()}`,
        { cache: "no-store" },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        analysis?: QaFeedbackConflictsAnalysisResponse | null;
      };
      if (data.analysis) setAnalysis(data.analysis);
    } catch {
      /* ignore */
    }
  }

  async function handleFetch(): Promise<void> {
    if (!user.userId) return;
    const trimmedCookie = cookie.trim();
    if (!trimmedCookie) {
      setError("Paste your fleetai.com session cookie first.");
      return;
    }

    setLoading(true);
    setError("");
    setFetchResult(null);
    setAnalysis(null);

    try {
      sessionStorage.setItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY, trimmedCookie);
    } catch {
      /* ignore */
    }

    try {
      const res = await fetch(
        "/api/special-projects/offboarding-review/qa-feedback-conflicts",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cookie: trimmedCookie,
            userId: user.userId,
            displayName: user.matchedDisplayName ?? user.csvName,
            email: user.csvEmail,
          }),
        },
      );
      const data = (await res.json()) as QaFeedbackConflictsFetchResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      setFetchResult(data);
      await loadCachedAnalysis(user.userId, user.csvEmail);
    } catch (fetchError) {
      setError(
        fetchError instanceof Error ? fetchError.message : "Failed to load conflict data",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleAnalyze(): Promise<void> {
    if (!fetchResult || !user.userId) return;
    setAnalyzing(true);
    setError("");
    try {
      const res = await fetch(
        "/api/special-projects/offboarding-review/qa-feedback-conflicts/analyze",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: user.userId,
            email: user.csvEmail,
            displayName,
            cases: fetchResult.cases,
          }),
        },
      );
      const data = (await res.json()) as QaFeedbackConflictsAnalysisResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      setAnalysis(data);
      onAnalysisComplete?.(data);
    } catch (analyzeError) {
      setError(
        analyzeError instanceof Error
          ? analyzeError.message
          : "Failed to analyze conflicts",
      );
    } finally {
      setAnalyzing(false);
    }
  }

  const analysisByFeedbackId = new Map(
    (analysis?.analysis.items ?? []).map((item) => [item.subjectFeedbackId, item]),
  );

  function handleExportPdf(): void {
    if (!user.userId || !fetchResult || !analysis) return;
    setExporting(true);
    setError("");
    try {
      const pdfInput: OffboardingQaFeedbackConflictsPdfInput = {
        generatedAtIso: new Date().toISOString(),
        fetchedAtIso: fetchResult.fetchedAtIso,
        user: {
          userId: user.userId,
          displayName,
          email: user.csvEmail,
        },
        cases: fetchResult.cases,
        analysis,
      };
      downloadOffboardingQaFeedbackConflictsPdf(pdfInput);
    } catch (exportError) {
      setError(
        exportError instanceof Error ? exportError.message : "Failed to export PDF",
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      {hideTrigger ? null : (
        <button
          type="button"
          disabled={!user.userId}
          onClick={openModal}
          className="rounded-lg border border-zinc-600 px-3 py-1.5 text-xs text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
        >
          Identify potential conflicts
        </button>
      )}

      <dialog
        ref={dialogRef}
        className="max-h-[90vh] w-[min(56rem,calc(100vw-2rem))] max-w-none rounded-2xl border border-zinc-700 bg-zinc-950 p-0 text-zinc-100 shadow-2xl backdrop:bg-black/70"
        onClose={() => setError("")}
      >
        <div className="flex max-h-[90vh] flex-col">
          <header className="border-b border-zinc-800 px-5 py-4">
            <h2 className="text-lg font-semibold text-zinc-50">
              Identify potential conflicts
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              Up to 5 most recent tasks where {displayName} reviewed and another QA left
              feedback afterward — checks for gaps or conflicts in their review.
            </p>
          </header>

          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <label className="block text-xs text-zinc-500">
              Fleet session cookie
              <textarea
                value={cookie}
                onChange={(event) => setCookie(event.target.value)}
                rows={2}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-200"
                placeholder="Paste fleetai.com cookie…"
              />
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={loading || !user.userId}
                onClick={() => void handleFetch()}
                className="rounded-lg bg-amber-600/90 px-4 py-2 text-sm font-medium text-zinc-950 hover:bg-amber-500 disabled:opacity-50"
              >
                {loading ? "Loading…" : "Load recent reviews"}
              </button>
              <button
                type="button"
                disabled={analyzing || !fetchResult || loading}
                onClick={() => void handleAnalyze()}
                className="rounded-lg border border-violet-700/80 bg-violet-950/40 px-4 py-2 text-sm text-violet-100 hover:border-violet-600 disabled:opacity-50"
              >
                {analyzing ? "Analyzing…" : "Run LLM analysis"}
              </button>
              <button
                type="button"
                disabled={
                  exporting || loading || analyzing || !analysis
                }
                onClick={handleExportPdf}
                title={
                  analysis
                    ? "Open printable report (Save as PDF)"
                    : "Run LLM analysis first"
                }
                className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
              >
                {exporting ? "Opening PDF…" : "Export report PDF"}
              </button>
              {fetchResult?.fleetExpertUrl ? (
                <a
                  href={fetchResult.fleetExpertUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:border-zinc-600"
                >
                  Open in Fleet
                </a>
              ) : null}
            </div>

            {error ? (
              <p className="text-sm text-rose-300" role="alert">
                {error}
              </p>
            ) : null}

            {fetchResult ? (
              <p className="text-xs text-zinc-500">
                {fetchResult.caseCount} task{fetchResult.caseCount === 1 ? "" : "s"} with
                later reviewer feedback (max 5) · fetched {dateLabel(fetchResult.fetchedAtIso)}
              </p>
            ) : null}

            {analysis ? <AnalysisPanel analysis={analysis} /> : null}

            {fetchResult?.cases.length ? (
              <div className="space-y-3">
                {fetchResult.cases.map((qaCase) => (
                  <ConflictCaseCard
                    key={`${qaCase.taskId}-${qaCase.subjectFeedbackId}`}
                    qaCase={qaCase}
                    itemAnalysis={analysisByFeedbackId.get(qaCase.subjectFeedbackId)}
                  />
                ))}
              </div>
            ) : fetchResult && fetchResult.caseCount === 0 ? (
              <p className="text-sm text-zinc-500">
                No tasks found where another reviewer left feedback after this QA (within
                scanned history).
              </p>
            ) : null}
          </div>

          <footer className="border-t border-zinc-800 px-5 py-3">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:border-zinc-600"
            >
              Close
            </button>
          </footer>
        </div>
      </dialog>
    </>
  );
});
