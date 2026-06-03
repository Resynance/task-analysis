"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { OFFBOARDING_FLEET_COOKIE_STORAGE_KEY } from "@/lib/offboarding-review-fleet-cookie";
import type { OffboardingReviewPerson } from "@/lib/offboarding-review-shared";

type IngestResponse = {
  synced?: number;
  skipped?: number;
  missingFound?: number;
  alreadyIngested?: number;
  message?: string;
  error?: string;
};

type Props = {
  user: OffboardingReviewPerson;
  /** When set, shows only inside a parent (e.g. modal) without margin wrapper. */
  compact?: boolean;
  onComplete?: (result: IngestResponse) => void;
};

export function OffboardingReviewIngestMissingTasks({
  user,
  compact = false,
  onComplete,
}: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    setSuccess("");
    setError("");
  }, [user.userId]);

  async function handleIngest(): Promise<void> {
    if (!user.userId) return;

    let cookie = "";
    try {
      cookie = sessionStorage.getItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY) ?? "";
    } catch {
      /* ignore */
    }
    const trimmedCookie = cookie.trim();
    if (!trimmedCookie) {
      setError(
        "Fleet session cookie required. Use Get My Tasks first, or paste your cookie there.",
      );
      return;
    }

    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const res = await fetch(
        "/api/special-projects/offboarding-review/ingest-missing-tasks",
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
      const data = (await res.json()) as IngestResponse;
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }

      const msg =
        data.message ??
        (data.synced
          ? `Ingested ${data.synced} task(s).`
          : "No missing tasks to ingest.");
      setSuccess(msg);
      onComplete?.(data);
      if (!onComplete) {
        router.refresh();
      }
    } catch (ingestError) {
      setError(
        ingestError instanceof Error
          ? ingestError.message
          : "Failed to ingest missing tasks",
      );
    } finally {
      setLoading(false);
    }
  }

  const buttonClass = compact
    ? "rounded-lg border border-violet-800/80 bg-violet-950/40 px-4 py-2 text-sm font-medium text-violet-100 transition hover:bg-violet-950/70 disabled:cursor-not-allowed disabled:opacity-50"
    : "mb-2 rounded-full border border-violet-800/70 bg-violet-950/30 px-3 py-1.5 text-xs font-medium text-violet-100 transition hover:border-violet-500/80 disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div className={compact ? undefined : "mb-1"}>
      <button
        type="button"
        disabled={!user.userId || loading}
        onClick={() => void handleIngest()}
        className={buttonClass}
        title={
          user.userId
            ? "Import missing Fleet tasks in production lifecycle (full prompt and metadata)"
            : "Requires a matched Fleet user id"
        }
      >
        {loading ? "Ingesting…" : "Ingest missing production tasks"}
      </button>
      {error ? (
        <p
          className={`text-xs text-rose-300 ${compact ? "mt-2" : "mt-1 max-w-xs"}`}
          role="alert"
        >
          {error}
        </p>
      ) : null}
      {success ? (
        <p className={`text-xs text-violet-200/90 ${compact ? "mt-2" : "mt-1 max-w-xs"}`}>
          {success}
        </p>
      ) : null}
    </div>
  );
}
