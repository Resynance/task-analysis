"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  downloadOffboardingRecentTasksPdf,
  type OffboardingRecentTasksPdfInput,
} from "@/lib/offboarding-recent-tasks-pdf";
import { OFFBOARDING_FLEET_COOKIE_STORAGE_KEY } from "@/lib/offboarding-review-fleet-cookie";
import type { OffboardingReviewPerson } from "@/lib/offboarding-review-shared";
import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";
import type { FleetRecentTaskTimelineEntry } from "@/lib/fleet-recent-task-timeline";
import {
  recentTaskFeedbackVerdictLabel,
  type RecentTaskFeedbackAnalysisResponse,
  type RecentTaskFeedbackVerdict,
} from "@/lib/offboarding-recent-tasks-feedback-analysis-types";

type RecentTasksResponse = {
  taskCount?: number;
  fetchedAtIso?: string;
  fleetExpertUrl?: string;
  tasks?: FleetRecentTaskSummary[];
  error?: string;
};

type Props = {
  user: OffboardingReviewPerson;
  hideTrigger?: boolean;
};

export type OffboardingReviewRecentTasksModalHandle = {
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

function promptPreview(prompt: string | null, maxLen = 280): string {
  if (!prompt?.trim()) return "—";
  const trimmed = prompt.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen)}…`;
}

function feedbackTone(entry: Extract<FleetRecentTaskTimelineEntry, { kind: "feedback" }>): string {
  if (entry.isPositive) {
    return "border-emerald-900/60 bg-emerald-950/20 text-emerald-100/90";
  }
  if (entry.rejectionReasonLabel) {
    return "border-rose-900/60 bg-rose-950/20 text-rose-100/90";
  }
  return "border-amber-900/60 bg-amber-950/20 text-amber-100/90";
}

function TimelineEntry({ entry }: { entry: FleetRecentTaskTimelineEntry }) {
  if (entry.kind === "version") {
    return (
      <div className="rounded-lg border border-zinc-700/80 bg-zinc-900/70 p-3">
        <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-wide text-zinc-500">
          <span className="rounded-full border border-sky-800/70 bg-sky-950/30 px-2 py-0.5 font-medium text-sky-200/90">
            Version {entry.versionNo ?? "?"}
          </span>
          {entry.envKey ? <span>{entry.envKey}</span> : null}
          <span>{dateLabel(entry.createdAt)}</span>
        </div>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">
          {promptPreview(entry.prompt, 1200)}
        </p>
      </div>
    );
  }

  return (
    <div className={`rounded-lg border p-3 ${feedbackTone(entry)}`}>
      <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-wide opacity-80">
        <span className="rounded-full border border-current/30 px-2 py-0.5 font-medium">
          QA feedback
        </span>
        {entry.isPositive ? <span>Approved</span> : <span>Revision requested</span>}
        {entry.rejectionReasonLabel ? (
          <span className="normal-case">{entry.rejectionReasonLabel}</span>
        ) : null}
        {entry.promptQualityRating ? (
          <span className="normal-case">Rating: {entry.promptQualityRating}</span>
        ) : null}
        <span>{dateLabel(entry.createdAt)}</span>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">
        {entry.feedbackContent ?? "—"}
      </p>
    </div>
  );
}

function verdictTone(verdict: RecentTaskFeedbackVerdict): string {
  switch (verdict) {
    case "addressed":
      return "border-emerald-900/60 bg-emerald-950/25 text-emerald-100/90";
    case "partially_addressed":
      return "border-amber-900/60 bg-amber-950/25 text-amber-100/90";
    case "ignored_or_missed":
      return "border-rose-900/60 bg-rose-950/25 text-rose-100/90";
    case "not_applicable":
      return "border-zinc-700/80 bg-zinc-900/70 text-zinc-300";
  }
}

function FeedbackAnalysisPanel({
  analysis,
}: {
  analysis: RecentTaskFeedbackAnalysisResponse;
}) {
  return (
    <section className="space-y-4 rounded-xl border border-violet-900/50 bg-violet-950/15 p-4">
      <h3 className="text-sm font-semibold text-violet-100">Feedback follow-through analysis</h3>

      <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
        <p className="text-sm leading-relaxed text-zinc-200">
          {analysis.analysis.overallSummary}
        </p>
      </div>

      {analysis.analysis.patterns?.length ? (
        <div>
          <p className="text-xs uppercase tracking-wide text-zinc-500">Patterns</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-300">
            {analysis.analysis.patterns.map((pattern) => (
              <li key={pattern}>{pattern}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-3">
        {analysis.analysis.tasks.map((task) => (
          <article
            key={task.taskKey}
            className="rounded-lg border border-zinc-800/80 bg-zinc-950/40 p-3"
          >
            <p className="font-[family-name:var(--font-mono)] text-sm text-zinc-100">
              {task.taskKey}
            </p>
            <p className="mt-1 text-sm text-zinc-400">{task.taskSummary}</p>
            {task.items.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {task.items.map((item) => (
                  <li
                    key={`${task.taskKey}-${item.feedbackId}`}
                    className={`rounded-lg border p-2.5 ${verdictTone(item.verdict)}`}
                  >
                    <p className="text-xs font-medium uppercase tracking-wide">
                      Feedback #{item.feedbackId} · {recentTaskFeedbackVerdictLabel(item.verdict)}
                    </p>
                    <p className="mt-1.5 text-sm leading-relaxed">{item.rationale}</p>
                  </li>
                ))}
              </ul>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}

function TaskCard({ task }: { task: FleetRecentTaskSummary }) {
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
            {task.key ?? task.id.slice(0, 8)}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            {task.taskLifecycleStatus ?? "—"}
            {task.envKey ? ` · ${task.envKey}` : ""}
            {task.projectName ? ` · ${task.projectName}` : ""}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Created {dateLabel(task.createdAt)}
            {task.currentVersionNo != null
              ? ` · current v${task.currentVersionNo}`
              : null}
            {" · "}
            {task.versionCount} version{task.versionCount === 1 ? "" : "s"}
            {" · "}
            {task.feedbackCount} feedback
          </p>
        </div>
        <span className="shrink-0 text-xs text-zinc-500">{expanded ? "Hide" : "Show"}</span>
      </button>

      {expanded ? (
        <div className="space-y-3 border-t border-zinc-800/80 px-4 py-3">
          {task.timeline.length === 0 ? (
            <p className="text-sm text-zinc-500">No version history found.</p>
          ) : (
            task.timeline.map((entry) => (
              <TimelineEntry
                key={
                  entry.kind === "version"
                    ? `version-${entry.versionId}`
                    : `feedback-${entry.id}`
                }
                entry={entry}
              />
            ))
          )}
        </div>
      ) : null}
    </article>
  );
}

export const OffboardingReviewRecentTasksModal = forwardRef<
  OffboardingReviewRecentTasksModalHandle,
  Props
>(function OffboardingReviewRecentTasksModal({ user, hideTrigger = false }, ref) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [cookie, setCookie] = useState("");
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<RecentTasksResponse | null>(null);
  const [feedbackAnalysis, setFeedbackAnalysis] =
    useState<RecentTaskFeedbackAnalysisResponse | null>(null);

  const displayName = user.matchedDisplayName ?? user.csvName ?? "User";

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

  async function loadCachedFeedbackAnalysis(
    userId: string,
    email: string | null,
  ): Promise<void> {
    try {
      const params = new URLSearchParams({ userId });
      if (email) params.set("email", email);
      const res = await fetch(
        `/api/special-projects/offboarding-review/recent-tasks/analyze-feedback?${params.toString()}`,
        { cache: "no-store" },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        analysis?: RecentTaskFeedbackAnalysisResponse | null;
      };
      if (data.analysis) setFeedbackAnalysis(data.analysis);
    } catch {
      /* ignore cache load failures */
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
    setResult(null);
    setFeedbackAnalysis(null);
    try {
      sessionStorage.setItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY, trimmedCookie);
    } catch {
      /* ignore */
    }

    try {
      const res = await fetch(
        "/api/special-projects/offboarding-review/recent-tasks",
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
      const data = (await res.json()) as RecentTasksResponse;
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      setResult(data);
      await loadCachedFeedbackAnalysis(user.userId, user.csvEmail);
    } catch (fetchError) {
      setError(
        fetchError instanceof Error ? fetchError.message : "Failed to fetch tasks",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleAnalyzeFeedback(): Promise<void> {
    if (!result?.tasks?.length || !user.userId) return;
    setAnalyzing(true);
    setError("");
    try {
      const res = await fetch(
        "/api/special-projects/offboarding-review/recent-tasks/analyze-feedback",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: user.userId,
            email: user.csvEmail,
            displayName,
            tasks: result.tasks,
          }),
        },
      );
      const data = (await res.json()) as RecentTaskFeedbackAnalysisResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      setFeedbackAnalysis(data);
    } catch (analyzeError) {
      setError(
        analyzeError instanceof Error
          ? analyzeError.message
          : "Failed to analyze feedback follow-through",
      );
    } finally {
      setAnalyzing(false);
    }
  }

  function handleExportPdf(): void {
    if (!user.userId || !result?.tasks?.length) return;
    setExporting(true);
    setError("");
    try {
      const pdfInput: OffboardingRecentTasksPdfInput = {
        generatedAtIso: result.fetchedAtIso ?? new Date().toISOString(),
        user: {
          userId: user.userId,
          displayName: displayName,
          email: user.csvEmail,
        },
        tasks: result.tasks,
        feedbackAnalysis,
      };
      downloadOffboardingRecentTasksPdf(pdfInput);
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? exportError.message
          : "Failed to export PDF",
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      {!hideTrigger ? (
        <button
          type="button"
          disabled={!user.userId}
          onClick={openModal}
          className="rounded-full border border-violet-800/70 bg-violet-950/30 px-3 py-1.5 text-xs font-medium text-violet-100 transition hover:border-violet-500/80 disabled:cursor-not-allowed disabled:opacity-50"
          title={
            user.userId
              ? "View the 10 most recent production tasks with version history and QA feedback"
              : "Requires a matched Fleet user id"
          }
        >
          Recent 10 Production Tasks
        </button>
      ) : null}

      <dialog
        ref={dialogRef}
        className="fixed left-1/2 top-1/2 z-[200] m-0 max-h-[min(92vh,860px)] w-[calc(100%-2rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-950 p-0 text-zinc-200 shadow-2xl [&::backdrop]:bg-black/70"
        aria-labelledby={`recent-tasks-title-${user.id}`}
        onClick={(e) => {
          if (e.target === e.currentTarget && !loading) closeModal();
        }}
      >
        <div className="flex max-h-[min(92vh,860px)] flex-col">
          <div className="shrink-0 border-b border-zinc-800/80 px-5 py-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2
                  id={`recent-tasks-title-${user.id}`}
                  className="text-lg font-semibold text-zinc-50"
                >
                  Recent 10 Production Tasks
                </h2>
                <p className="mt-1 text-sm text-zinc-500">
                  {displayName}
                  {user.csvEmail ? ` · ${user.csvEmail}` : ""}
                </p>
                <p className="mt-2 text-xs text-zinc-500">
                  Loads the user&apos;s 10 most recent production Fleet tasks with
                  every prompt version and QA feedback interleaved in chronological
                  order.
                </p>
              </div>
              <form method="dialog" className="shrink-0">
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-400 transition hover:text-zinc-200 disabled:opacity-50"
                >
                  Close
                </button>
              </form>
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <label className="flex flex-col gap-1.5 text-sm text-zinc-400">
              <span>Session cookie</span>
              <textarea
                value={cookie}
                onChange={(e) => setCookie(e.target.value)}
                rows={3}
                placeholder="sb-…-auth-token=…; current-team-id=…"
                autoComplete="off"
                disabled={loading}
                className="font-[family-name:var(--font-mono)] rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-violet-700/80 focus:outline-none disabled:opacity-50"
              />
            </label>

            <div className="flex flex-wrap items-start gap-2">
              <button
                type="button"
                disabled={loading || !user.userId}
                onClick={() => void handleFetch()}
                className="rounded-lg border border-violet-800/80 bg-violet-950/40 px-4 py-2 text-sm font-medium text-violet-100 transition hover:bg-violet-950/70 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? "Loading…" : "Load production tasks"}
              </button>
              {result?.fleetExpertUrl ? (
                <a
                  href={result.fleetExpertUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-300 transition hover:border-zinc-500"
                >
                  Open in Fleet
                </a>
              ) : null}
              {result?.tasks?.length ? (
                <>
                  <button
                    type="button"
                    disabled={analyzing || loading}
                    onClick={() => void handleAnalyzeFeedback()}
                    className="rounded-lg border border-violet-800/80 bg-violet-950/40 px-4 py-2 text-sm font-medium text-violet-100 transition hover:bg-violet-950/70 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {analyzing ? "Analyzing feedback…" : "Analyze feedback follow-through"}
                  </button>
                  <button
                    type="button"
                    disabled={exporting || loading}
                    onClick={handleExportPdf}
                    className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-300 transition hover:border-zinc-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {exporting ? "Opening PDF…" : "Export PDF"}
                  </button>
                </>
              ) : null}
            </div>

            {error ? (
              <p className="text-sm text-rose-300" role="alert">
                {error}
              </p>
            ) : null}

            {result ? (
              <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4 text-sm">
                <p className="text-zinc-200">
                  Loaded <strong>{result.taskCount ?? 0}</strong> production tasks
                  {result.fetchedAtIso ? ` · ${dateLabel(result.fetchedAtIso)}` : null}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Use Analyze feedback follow-through to ask the configured LLM whether
                  revision feedback was incorporated in later prompt versions.
                </p>
              </div>
            ) : null}

            {feedbackAnalysis ? (
              <FeedbackAnalysisPanel analysis={feedbackAnalysis} />
            ) : null}

            {result?.tasks?.length ? (
              <div className="space-y-3">
                {result.tasks.map((task) => (
                  <TaskCard key={task.id} task={task} />
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </dialog>
    </>
  );
});
