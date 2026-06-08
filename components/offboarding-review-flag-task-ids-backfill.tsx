"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  roster: "task_writers" | "qa_feedback";
};

export function OffboardingReviewFlagTaskIdsBackfill({ roster }: Props) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");

  async function handleBackfill() {
    setRunning(true);
    setMessage("");
    try {
      const res = await fetch(
        "/api/special-projects/offboarding-review/backfill-flag-task-ids",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ roster }),
        },
      );
      const data = (await res.json()) as {
        result?: {
          updatedCount: number;
          snapshotAvailable: boolean;
          users: Array<{ displayName: string; relevantTaskIds: string[] }>;
        };
        warning?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? `Backfill failed (${res.status})`);
      }
      const { result } = data;
      if (data.warning) {
        setMessage(data.warning);
        return;
      }
      if (!result) {
        setMessage("No result returned.");
        return;
      }
      if (result.updatedCount === 0) {
        setMessage(
          "No updates — task IDs are already stored, or no flag-import users matched the snapshot.",
        );
        return;
      }
      setMessage(
        `Saved task IDs for ${result.updatedCount} user${result.updatedCount === 1 ? "" : "s"}.`,
      );
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Backfill failed.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={running}
        onClick={() => void handleBackfill()}
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-200 hover:border-zinc-600 disabled:opacity-50"
      >
        {running ? "Pulling…" : "Save flag task IDs to disk"}
      </button>
      <span className="text-xs text-zinc-500">
        Fills missing task IDs for flag imports from{" "}
        <span className="font-mono">projects/senior-review-flags/snapshot.json</span>
      </span>
      {message ? <p className="w-full text-sm text-zinc-400">{message}</p> : null}
    </div>
  );
}
