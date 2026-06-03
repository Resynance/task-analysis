"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { OFFBOARDING_FLEET_COOKIE_STORAGE_KEY } from "@/lib/offboarding-review-fleet-cookie";
import type { OffboardingReviewPerson } from "@/lib/offboarding-review-shared";

type BulkIngestResponse = {
  userCount?: number;
  usersProcessed?: number;
  usersFailed?: number;
  usersWithSync?: number;
  totalSynced?: number;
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
  users: OffboardingReviewPerson[];
};

export function OffboardingReviewBulkIngestMissingTasks({ users }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [cookie, setCookie] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<BulkIngestResponse | null>(null);

  const ingestableUsers = useMemo(
    () =>
      users.filter((user): user is OffboardingReviewPerson & { userId: string } =>
        Boolean(user.userId),
      ),
    [users],
  );

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY);
      if (saved) setCookie(saved);
    } catch {
      /* ignore */
    }
  }, []);

  async function handleBulkIngest(): Promise<void> {
    const trimmedCookie = cookie.trim();
    if (!trimmedCookie) {
      setError("Paste your fleetai.com session cookie first.");
      return;
    }
    if (ingestableUsers.length === 0) {
      setError("No dashboard users with a matched Fleet user id.");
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
        "/api/special-projects/offboarding-review/ingest-all-missing-tasks",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cookie: trimmedCookie,
            users: ingestableUsers.map((user) => ({
              userId: user.userId,
              displayName: user.matchedDisplayName ?? user.csvName,
              email: user.csvEmail,
            })),
          }),
        },
      );
      const data = (await res.json()) as BulkIngestResponse;
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      setResult(data);
      if ((data.totalSynced ?? 0) > 0) {
        router.refresh();
      }
    } catch (bulkError) {
      setError(
        bulkError instanceof Error
          ? bulkError.message
          : "Failed to bulk ingest missing tasks",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="border-b border-zinc-800/80 px-4 py-3">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="text-sm text-violet-200/90 underline-offset-2 hover:text-violet-100 hover:underline"
      >
        {open ? "Hide bulk ingest" : "Bulk ingest missing production tasks…"}
      </button>

      {open ? (
        <div className="mt-3 space-y-3 rounded-xl border border-violet-900/40 bg-violet-950/15 p-4">
          <p className="text-xs text-zinc-400">
            Fetches Fleet tasks for all{" "}
            <strong className="font-medium text-zinc-300">
              {ingestableUsers.length}
            </strong>{" "}
            matched user(s) on this dashboard and imports missing{" "}
            <strong className="font-medium text-zinc-300">production</strong> tasks
            into the prompt library. Supabase settings come from{" "}
            <code className="text-zinc-500">fleet-api-config.json</code>; paste your
            Fleet session cookie below.
          </p>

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

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading || ingestableUsers.length === 0}
              onClick={() => void handleBulkIngest()}
              className="rounded-lg border border-violet-800/80 bg-violet-950/40 px-4 py-2 text-sm font-medium text-violet-100 transition hover:bg-violet-950/70 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading
                ? `Ingesting for ${ingestableUsers.length} users…`
                : `Ingest missing production tasks for all ${ingestableUsers.length} users`}
            </button>
          </div>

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
              {(result.usersWithSync ?? 0) > 0 && result.users?.length ? (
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
    </div>
  );
}
