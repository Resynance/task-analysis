"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { isProductionTaskLifecycleStatus } from "@/lib/task-lifecycle";
import { OffboardingReviewIngestMissingTasks } from "@/components/offboarding-review-ingest-missing-tasks";
import { OFFBOARDING_FLEET_COOKIE_STORAGE_KEY } from "@/lib/offboarding-review-fleet-cookie";
import {
  formatFirstDraftAhtBucketLine,
  overallFirstDraftAhtSeconds,
} from "@/lib/fleet-expert-first-draft-aht";
import {
  formatAvgCreationTimePerTask,
  type OffboardingReviewExpertTaskStatsSnapshot,
  type OffboardingReviewPerson,
} from "@/lib/offboarding-review-shared";

export type OffboardingFetchedFleetTask = {
  id: string;
  key: string | null;
  task_lifecycle_status: string | null;
  created_at: string | null;
  env_key: string | null;
  project_name: string | null;
  project_key: string | null;
  hasQaFeedback: boolean;
  ingestStatus: "ingested" | "missing";
  localPromptId: string | null;
};

type FetchTasksResponse = {
  taskCount?: number;
  ingestedCount?: number;
  missingCount?: number;
  fetchedAtIso?: string;
  savedPath?: string;
  fleetExpertUrl?: string;
  tasks?: OffboardingFetchedFleetTask[];
  expertTaskStats?: OffboardingReviewExpertTaskStatsSnapshot | null;
  expertTaskStatsError?: string | null;
  error?: string;
};

type Props = {
  user: OffboardingReviewPerson;
  hideTrigger?: boolean;
  onExpertTaskStatsUpdated?: (
    userId: string,
    stats: OffboardingReviewExpertTaskStatsSnapshot,
  ) => void;
};

export type OffboardingReviewModalHandle = {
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

export const OffboardingReviewGetTasksModal = forwardRef<
  OffboardingReviewModalHandle,
  Props
>(function OffboardingReviewGetTasksModal(
  { user, hideTrigger = false, onExpertTaskStatsUpdated },
  ref,
) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [cookie, setCookie] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<FetchTasksResponse | null>(null);

  const displayName = user.matchedDisplayName ?? user.csvName ?? "User";

  const missingProductionCount = useMemo(() => {
    if (!result?.tasks?.length) return 0;
    return result.tasks.filter(
      (task) =>
        task.ingestStatus === "missing" &&
        isProductionTaskLifecycleStatus(task.task_lifecycle_status),
    ).length;
  }, [result?.tasks]);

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
        "/api/special-projects/offboarding-review/fetch-tasks",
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
      const data = (await res.json()) as FetchTasksResponse;
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      setResult(data);
      if (data.expertTaskStats && user.userId) {
        onExpertTaskStatsUpdated?.(user.userId, data.expertTaskStats);
      }
    } catch (fetchError) {
      setError(
        fetchError instanceof Error ? fetchError.message : "Failed to fetch tasks",
      );
    } finally {
      setLoading(false);
    }
  }

  function downloadJson(): void {
    if (!result?.tasks?.length) return;
    const blob = new Blob([JSON.stringify(result.tasks, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `fleet-tasks-${user.userId ?? user.id}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      {!hideTrigger ? (
        <button
          type="button"
          disabled={!user.userId}
          onClick={openModal}
          className="rounded-full border border-emerald-800/70 bg-emerald-950/30 px-3 py-1.5 text-xs font-medium text-emerald-100 transition hover:border-emerald-500/80 disabled:cursor-not-allowed disabled:opacity-50"
          title={
            user.userId
              ? "Fetch all eval tasks for this user from Fleet (Supabase)"
              : "Requires a matched Fleet user id"
          }
        >
          Get My Tasks
        </button>
      ) : null}

      <dialog
        ref={dialogRef}
        className="fixed left-1/2 top-1/2 z-[200] m-0 max-h-[min(92vh,820px)] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-950 p-0 text-zinc-200 shadow-2xl [&::backdrop]:bg-black/70"
        aria-labelledby={`get-tasks-title-${user.id}`}
        onClick={(e) => {
          if (e.target === e.currentTarget && !loading) closeModal();
        }}
      >
        <div className="flex max-h-[min(92vh,820px)] flex-col">
          <div className="shrink-0 border-b border-zinc-800/80 px-5 py-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2
                  id={`get-tasks-title-${user.id}`}
                  className="text-lg font-semibold text-zinc-50"
                >
                  Get My Tasks
                </h2>
                <p className="mt-1 text-sm text-zinc-500">
                  {displayName}
                  {user.csvEmail ? ` · ${user.csvEmail}` : ""}
                </p>
                <p className="mt-2 text-xs text-zinc-500">
                  Supabase URL, anon key, and team id come from{" "}
                  <code className="text-zinc-400">projects/offboarding-review/fleet-api-config.json</code>{" "}
                  (extracted from your Fleet HAR). Only your session cookie changes — paste
                  the full Cookie header from DevTools while logged into fleetai.com.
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
                className="font-[family-name:var(--font-mono)] rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-emerald-700/80 focus:outline-none disabled:opacity-50"
              />
            </label>

            <div className="flex flex-wrap items-start gap-2">
              <button
                type="button"
                disabled={loading || !user.userId}
                onClick={() => void handleFetch()}
                className="rounded-lg border border-emerald-800/80 bg-emerald-950/40 px-4 py-2 text-sm font-medium text-emerald-100 transition hover:bg-emerald-950/70 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? "Fetching…" : "Retrieve tasks"}
              </button>
              {missingProductionCount > 0 ? (
                <OffboardingReviewIngestMissingTasks
                  user={user}
                  compact
                  onComplete={() => void handleFetch()}
                />
              ) : null}
              {result?.tasks?.length ? (
                <button
                  type="button"
                  onClick={downloadJson}
                  className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-300 transition hover:border-zinc-500"
                >
                  Download JSON
                </button>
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
            </div>

            {error ? (
              <p className="text-sm text-rose-300" role="alert">
                {error}
              </p>
            ) : null}

            {result ? (
              <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4 text-sm">
                <p className="text-zinc-200">
                  Retrieved <strong>{result.taskCount ?? 0}</strong> tasks
                  {result.fetchedAtIso
                    ? ` · ${dateLabel(result.fetchedAtIso)}`
                    : null}
                </p>
                <p className="mt-1 text-zinc-400">
                  <span className="text-emerald-300/90">
                    {result.ingestedCount ?? 0} ingested
                  </span>
                  {" · "}
                  <span className="text-amber-300/90">
                    {result.missingCount ?? 0} missing locally
                  </span>
                  {missingProductionCount > 0 &&
                  missingProductionCount !== (result.missingCount ?? 0) ? (
                    <>
                      {" "}
                      <span className="text-violet-300/90">
                        ({missingProductionCount} production, ingestable)
                      </span>
                    </>
                  ) : null}
                </p>
                {result.expertTaskStats?.avgCreationTimeSeconds != null ||
                (result.expertTaskStats?.firstDraftAhtByEnvironment.length ?? 0) > 0 ? (
                  <div className="mt-2 text-zinc-300">
                    <p>
                      First-draft avg:{" "}
                      <strong>
                        {formatAvgCreationTimePerTask(
                          overallFirstDraftAhtSeconds(
                            result.expertTaskStats?.firstDraftAhtByEnvironment ?? [],
                          ) ?? result.expertTaskStats?.avgCreationTimeSeconds ?? null,
                        )}
                      </strong>
                      {result.expertTaskStats?.acceptanceRate != null
                        ? ` · ${result.expertTaskStats.acceptanceRate}% acceptance`
                        : ""}
                    </p>
                    {(result.expertTaskStats?.firstDraftAhtByEnvironment.length ?? 0) >
                    0 ? (
                      <ul className="mt-1 space-y-0.5 text-xs text-zinc-500">
                        {result.expertTaskStats!.firstDraftAhtByEnvironment.map((bucket) => (
                          <li key={bucket.groupKey}>
                            {formatFirstDraftAhtBucketLine(
                              bucket,
                              formatAvgCreationTimePerTask,
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : result.expertTaskStatsError ? (
                  <p className="mt-2 text-sm text-amber-200/90" role="status">
                    Avg time per task unavailable: {result.expertTaskStatsError}
                  </p>
                ) : null}
                {result.savedPath ? (
                  <p className="mt-1 font-[family-name:var(--font-mono)] text-xs text-zinc-500">
                    Saved to {result.savedPath}
                  </p>
                ) : null}
              </div>
            ) : null}

            {result?.tasks && result.tasks.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-zinc-800/80">
                <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800/80 text-zinc-500">
                      <th className="px-3 py-2 font-medium">Ingest</th>
                      <th className="px-3 py-2 font-medium">Key</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">QA reviewed</th>
                      <th className="px-3 py-2 font-medium">Env</th>
                      <th className="px-3 py-2 font-medium">Project</th>
                      <th className="px-3 py-2 font-medium">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.tasks.slice(0, 100).map((task) => (
                      <tr key={task.id} className="border-b border-zinc-800/50 last:border-0">
                        <td className="px-3 py-2">
                          {task.ingestStatus === "ingested" ? (
                            task.localPromptId ? (
                              <a
                                href={`/?prompt=${encodeURIComponent(task.localPromptId)}`}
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
                            <span className="rounded-full border border-amber-900/70 bg-amber-950/25 px-2 py-0.5 text-[11px] font-medium text-amber-200/90">
                              Missing
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-[family-name:var(--font-mono)] text-zinc-300">
                          {task.key ?? task.id.slice(0, 8)}
                        </td>
                        <td className="px-3 py-2 text-zinc-400">
                          {task.task_lifecycle_status ?? "—"}
                        </td>
                        <td className="px-3 py-2">
                          {task.hasQaFeedback ? (
                            <span className="rounded-full border border-sky-900/70 bg-sky-950/25 px-2 py-0.5 text-[11px] font-medium text-sky-200/90">
                              Yes
                            </span>
                          ) : (
                            <span className="text-zinc-500">No</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-zinc-400">{task.env_key ?? "—"}</td>
                        <td className="px-3 py-2 text-zinc-400">
                          {task.project_name ?? task.project_key ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-zinc-500">
                          {dateLabel(task.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {result.tasks.length > 100 ? (
                  <p className="border-t border-zinc-800/80 px-3 py-2 text-xs text-zinc-500">
                    Showing first 100 of {result.tasks.length}. Download JSON for the full
                    list.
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
