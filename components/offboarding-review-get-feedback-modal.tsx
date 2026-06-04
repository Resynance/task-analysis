"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { OffboardingReviewIngestMissingFeedback } from "@/components/offboarding-review-ingest-missing-feedback";
import {
  downloadOffboardingQaProvidedFeedbackPdf,
  type OffboardingQaProvidedFeedbackPdfInput,
} from "@/lib/offboarding-qa-provided-feedback-pdf";
import { OFFBOARDING_FLEET_COOKIE_STORAGE_KEY } from "@/lib/offboarding-review-fleet-cookie";
import type { OffboardingReviewPerson } from "@/lib/offboarding-review-shared";

export type OffboardingFetchedFleetFeedback = {
  id: number;
  createdAt: string | null;
  feedbackContent: string | null;
  isPositive: boolean;
  isAdmin: boolean;
  isSystem: boolean;
  promptQualityRating: string | null;
  rejectionReasonLabel: string | null;
  evalTaskId: string | null;
  taskKey: string | null;
  taskLifecycleStatus: string | null;
  projectName: string | null;
  projectKey: string | null;
  ingestStatus: "ingested" | "missing";
  localFeedbackId: string | null;
};

type FetchFeedbackResponse = {
  feedbackCount?: number;
  ingestedCount?: number;
  missingCount?: number;
  approvedCount?: number;
  rejectedCount?: number;
  fetchedAtIso?: string;
  savedPath?: string;
  fleetExpertUrl?: string;
  feedback?: OffboardingFetchedFleetFeedback[];
  error?: string;
};

type Props = {
  user: OffboardingReviewPerson;
  hideTrigger?: boolean;
  /** Called after a successful Fleet feedback fetch (e.g. refresh QA dashboard stats). */
  onFetched?: () => void;
};

export type OffboardingReviewFeedbackModalHandle = {
  open: () => void;
};

function dateLabel(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

function verdictLabel(isPositive: boolean): string {
  return isPositive ? "Approved" : "Rejected";
}

function excerpt(text: string | null, max = 72): string {
  if (!text?.trim()) return "—";
  const trimmed = text.trim();
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1)}…`;
}

export const OffboardingReviewGetFeedbackModal = forwardRef<
  OffboardingReviewFeedbackModalHandle,
  Props
>(function OffboardingReviewGetFeedbackModal(
  { user, hideTrigger = false, onFetched },
  ref,
) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [cookie, setCookie] = useState("");
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<FetchFeedbackResponse | null>(null);

  const displayName = user.matchedDisplayName ?? user.csvName ?? "User";

  const missingCount = useMemo(() => {
    if (!result?.feedback?.length) return 0;
    return result.feedback.filter((row) => row.ingestStatus === "missing").length;
  }, [result?.feedback]);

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
    try {
      sessionStorage.setItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY, trimmedCookie);
    } catch {
      /* ignore */
    }

    try {
      const res = await fetch(
        "/api/special-projects/offboarding-review/fetch-feedback",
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
      const data = (await res.json()) as FetchFeedbackResponse;
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      setResult(data);
      onFetched?.();
    } catch (fetchError) {
      setError(
        fetchError instanceof Error ? fetchError.message : "Failed to fetch feedback",
      );
    } finally {
      setLoading(false);
    }
  }

  function downloadJson(): void {
    if (!result?.feedback?.length) return;
    const blob = new Blob([JSON.stringify(result.feedback, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `fleet-feedback-${user.userId ?? user.id}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function exportPdf(): Promise<void> {
    if (!user.userId) return;
    setExporting(true);
    setError("");
    try {
      const cookie =
        sessionStorage.getItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY)?.trim() ?? "";
      const res = await fetch(
        "/api/special-projects/offboarding-review/provided-feedback-pdf",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            cookie: cookie || undefined,
            userId: user.userId,
            displayName: user.matchedDisplayName ?? user.csvName ?? null,
            email: user.csvEmail ?? null,
          }),
          cache: "no-store",
        },
      );
      const data = (await res.json()) as {
        report?: OffboardingQaProvidedFeedbackPdfInput;
        error?: string;
      };
      if (!res.ok || !data.report) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      downloadOffboardingQaProvidedFeedbackPdf(data.report);
    } catch (exportError) {
      setError(
        exportError instanceof Error ? exportError.message : "Failed to export PDF",
      );
    } finally {
      setExporting(false);
    }
  }

  const reviewerUserHref = user.userId
    ? `/users/${encodeURIComponent(`id:${user.userId}`)}`
    : null;

  return (
    <>
      {!hideTrigger ? (
        <button
          type="button"
          disabled={!user.userId}
          onClick={openModal}
          className="rounded-full border border-sky-800/70 bg-sky-950/30 px-3 py-1.5 text-xs font-medium text-sky-100 transition hover:border-sky-500/80 disabled:cursor-not-allowed disabled:opacity-50"
          title={
            user.userId
              ? "Fetch QA feedback this user authored on others' tasks (Supabase)"
              : "Requires a matched Fleet user id"
          }
        >
          Get My Feedback
        </button>
      ) : null}

      <dialog
        ref={dialogRef}
        className="fixed left-1/2 top-1/2 z-[200] m-0 max-h-[min(92vh,820px)] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-950 p-0 text-zinc-200 shadow-2xl [&::backdrop]:bg-black/70"
        aria-labelledby={`get-feedback-title-${user.id}`}
        onClick={(e) => {
          if (e.target === e.currentTarget && !loading) closeModal();
        }}
      >
        <div className="flex max-h-[min(92vh,820px)] flex-col">
          <div className="shrink-0 border-b border-zinc-800/80 px-5 py-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2
                  id={`get-feedback-title-${user.id}`}
                  className="text-lg font-semibold text-zinc-50"
                >
                  Get My Feedback
                </h2>
                <p className="mt-1 text-sm text-zinc-500">
                  {displayName}
                  {user.csvEmail ? ` · ${user.csvEmail}` : ""}
                </p>
                <p className="mt-2 text-xs text-zinc-500">
                  Lists QA feedback this expert wrote on other users&apos; tasks (approvals
                  and rejections), matching Fleet expert profile → Activity. Compares each
                  row to the local feedback library by Fleet feedback id.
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
                rows={4}
                placeholder="sb-…-auth-token=…; current-team-id=…"
                autoComplete="off"
                disabled={loading}
                className="font-[family-name:var(--font-mono)] rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-sky-700/80 focus:outline-none disabled:opacity-50"
              />
            </label>

            <div className="flex flex-wrap items-start gap-2">
              <button
                type="button"
                disabled={loading || !user.userId}
                onClick={() => void handleFetch()}
                className="rounded-lg border border-sky-800/80 bg-sky-950/40 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-950/70 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? "Fetching…" : "Retrieve feedback"}
              </button>
              {missingCount > 0 ? (
                <OffboardingReviewIngestMissingFeedback
                  user={user}
                  compact
                  onComplete={() => void handleFetch()}
                />
              ) : null}
              {result?.feedback?.length ? (
                <>
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void exportPdf()}
                    className="rounded-lg border border-violet-800/70 bg-violet-950/30 px-4 py-2 text-sm font-medium text-violet-100 transition hover:border-violet-500/80 disabled:opacity-50"
                  >
                    {exporting ? "Building PDF…" : "Export PDF"}
                  </button>
                  <button
                    type="button"
                    onClick={downloadJson}
                    className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-300 transition hover:border-zinc-500"
                  >
                    Download JSON
                  </button>
                </>
              ) : null}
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
              {reviewerUserHref ? (
                <a
                  href={reviewerUserHref}
                  className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-300 transition hover:border-zinc-500"
                >
                  Local user page
                </a>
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
                  Retrieved <strong>{result.feedbackCount ?? 0}</strong> feedback rows
                  {result.fetchedAtIso
                    ? ` · ${dateLabel(result.fetchedAtIso)}`
                    : null}
                </p>
                <p className="mt-1 text-zinc-400">
                  <span className="text-emerald-300/90">
                    {result.approvedCount ?? 0} approved
                  </span>
                  {" · "}
                  <span className="text-amber-300/90">
                    {result.rejectedCount ?? 0} rejected
                  </span>
                </p>
                <p className="mt-1 text-zinc-400">
                  <span className="text-emerald-300/90">
                    {result.ingestedCount ?? 0} ingested locally
                  </span>
                  {" · "}
                  <span className="text-violet-300/90">
                    {result.missingCount ?? 0} missing locally
                  </span>
                </p>
                {result.savedPath ? (
                  <p className="mt-1 font-[family-name:var(--font-mono)] text-xs text-zinc-500">
                    Saved to {result.savedPath}
                  </p>
                ) : null}
              </div>
            ) : null}

            {result?.feedback && result.feedback.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-zinc-800/80">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800/80 text-zinc-500">
                      <th className="px-3 py-2 font-medium">Ingest</th>
                      <th className="px-3 py-2 font-medium">Verdict</th>
                      <th className="px-3 py-2 font-medium">Feedback</th>
                      <th className="px-3 py-2 font-medium">Task</th>
                      <th className="px-3 py-2 font-medium">Project</th>
                      <th className="px-3 py-2 font-medium">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.feedback.slice(0, 100).map((row) => (
                      <tr
                        key={row.id}
                        className="border-b border-zinc-800/50 last:border-0"
                      >
                        <td className="px-3 py-2">
                          {row.ingestStatus === "ingested" ? (
                            reviewerUserHref ? (
                              <a
                                href={reviewerUserHref}
                                className="rounded-full border border-emerald-800/70 bg-emerald-950/30 px-2 py-0.5 text-[11px] font-medium text-emerald-200/90 underline-offset-2 hover:underline"
                              >
                                Ingested
                              </a>
                            ) : (
                              <span className="rounded-full border border-emerald-800/70 bg-emerald-950/30 px-2 py-0.5 text-[11px] font-medium text-emerald-200/90">
                                Ingested
                              </span>
                            )
                          ) : (
                            <span className="rounded-full border border-violet-900/70 bg-violet-950/25 px-2 py-0.5 text-[11px] font-medium text-violet-200/90">
                              Missing
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={
                              row.isPositive
                                ? "text-emerald-300/90"
                                : "text-amber-300/90"
                            }
                          >
                            {verdictLabel(row.isPositive)}
                          </span>
                        </td>
                        <td className="max-w-[12rem] px-3 py-2 text-zinc-300">
                          {excerpt(row.feedbackContent)}
                          {row.promptQualityRating ? (
                            <span className="mt-0.5 block text-[10px] text-zinc-500">
                              {row.promptQualityRating}
                            </span>
                          ) : null}
                          {row.rejectionReasonLabel ? (
                            <span className="mt-0.5 block text-[10px] text-zinc-500">
                              {row.rejectionReasonLabel}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 font-[family-name:var(--font-mono)] text-zinc-400">
                          {row.taskKey ?? row.evalTaskId?.slice(0, 8) ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-zinc-400">
                          {row.projectName ?? row.projectKey ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-zinc-500">
                          {dateLabel(row.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {result.feedback.length > 100 ? (
                  <p className="border-t border-zinc-800/80 px-3 py-2 text-xs text-zinc-500">
                    Showing first 100 of {result.feedback.length}. Download JSON for the
                    full list.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </dialog>
    </>
  );
});
