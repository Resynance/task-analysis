"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  DISCARDED_TASK_WRITERS_FETCH_WINDOW_DAYS,
  type DiscardedTaskWritersProjectAuthor,
} from "@/lib/discarded-task-writers-types";
import { serializeProjectQueryValue, type ProjectFilter } from "@/lib/task-project";

type FetchResponse = {
  authorCount?: number;
  usersProcessed?: number;
  usersFailed?: number;
  totalSynced?: number;
  totalMissingFound?: number;
  message?: string;
  error?: string;
  users?: Array<{
    userId: string;
    displayName: string | null;
    ok: boolean;
    error: string | null;
    result?: { synced: number; message: string } | null;
  }>;
};

type Props = {
  projectFilter: ProjectFilter;
  authors: DiscardedTaskWritersProjectAuthor[];
};

export function DiscardedTaskWritersFetchProjectTasks({
  projectFilter,
  authors,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<FetchResponse | null>(null);

  async function handleFetch(): Promise<void> {
    if (authors.length === 0) {
      setError("No authors with a matched Fleet user id in this project yet.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const res = await fetch(
        "/api/special-projects/discarded-task-writers/fetch-project-tasks",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            project: serializeProjectQueryValue(projectFilter),
          }),
        },
      );
      const data = (await res.json()) as FetchResponse;
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      setResult(data);
      router.refresh();
    } catch (fetchError) {
      setError(
        fetchError instanceof Error
          ? fetchError.message
          : "Failed to fetch project tasks",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="rounded-lg border border-violet-800/80 bg-violet-950/40 px-4 py-2 text-sm font-medium text-violet-100 transition hover:bg-violet-950/70"
      >
        {open ? "Hide Fleet fetch" : "Fetch missing tasks for this project…"}
      </button>

      {open ? (
        <div className="basis-full space-y-3 rounded-xl border border-violet-900/40 bg-violet-950/15 p-4">
          <p className="text-xs leading-relaxed text-zinc-400">
            Pulls recent <span className="text-zinc-300">discarded</span> tasks from Fleet for
            this project, then runs <span className="text-zinc-300">Get My Tasks</span> for each
            known author (
            <span className="font-mono text-zinc-500">{authors.length}</span> writer
            {authors.length === 1 ? "" : "s"}). Imports missing tasks in{" "}
            <span className="text-zinc-300">all lifecycle states</span> (including{" "}
            <span className="text-zinc-300">discarded</span>) for this project only, limited
            to tasks created in the past{" "}
            <span className="text-zinc-300">{DISCARDED_TASK_WRITERS_FETCH_WINDOW_DAYS}</span>{" "}
            days.
            Requires a valid Fleet session on the server (
            <code className="font-mono text-zinc-600">FLEET_SESSION_COOKIE</code> /{" "}
            <code className="font-mono text-zinc-600">npm run fleet:login</code>).
          </p>

          <button
            type="button"
            disabled={loading || authors.length === 0}
            onClick={() => void handleFetch()}
            className="rounded-lg border border-violet-800/80 bg-violet-950/40 px-4 py-2 text-sm font-medium text-violet-100 transition hover:bg-violet-950/70 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? `Fetching for ${authors.length} author${authors.length === 1 ? "" : "s"}…`
              : `Fetch & ingest project tasks (${authors.length} author${authors.length === 1 ? "" : "s"})`}
          </button>

          {error ? (
            <p className="text-sm text-rose-300" role="alert">
              {error}
            </p>
          ) : null}

          {result ? (
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-3 text-sm text-zinc-300">
              <p>{result.message}</p>
              {(result.usersFailed ?? 0) > 0 && result.users?.length ? (
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-rose-200/90">
                  {result.users
                    .filter((user) => !user.ok)
                    .map((user) => (
                      <li key={user.userId}>
                        {user.displayName ?? user.userId}: {user.error}
                      </li>
                    ))}
                </ul>
              ) : null}
              {(result.totalSynced ?? 0) > 0 && result.users?.length ? (
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-violet-200/90">
                  {result.users
                    .filter((user) => user.ok && (user.result?.synced ?? 0) > 0)
                    .map((user) => (
                      <li key={user.userId}>
                        {user.displayName ?? user.userId}: {user.result?.synced} task(s)
                      </li>
                    ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
