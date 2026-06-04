"use client";

import { forwardRef, useImperativeHandle, useState } from "react";
import {
  downloadOffboardingUserTasksPdf,
  type OffboardingUserTasksPdfInput,
} from "@/lib/offboarding-user-tasks-pdf";
import { OFFBOARDING_FLEET_COOKIE_STORAGE_KEY } from "@/lib/offboarding-review-fleet-cookie";
import { parseOffboardingFetchJson } from "@/lib/offboarding-review-fetch";
import type { OffboardingReviewPerson } from "@/lib/offboarding-review-shared";

type Props = {
  user: OffboardingReviewPerson;
  hideTrigger?: boolean;
  onError?: (message: string) => void;
};

export type OffboardingReviewExportTasksPdfHandle = {
  exportPdf: () => void;
};

export const OffboardingReviewExportTasksPdf = forwardRef<
  OffboardingReviewExportTasksPdfHandle,
  Props
>(function OffboardingReviewExportTasksPdf(
  { user, hideTrigger = false, onError },
  ref,
) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleExport(): Promise<void> {
    if (!user.userId) return;
    setLoading(true);
    setError("");
    try {
      const cookie = sessionStorage.getItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY)?.trim() ?? "";
      const res = await fetch(
        "/api/special-projects/offboarding-review/tasks-pdf",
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
      const data = await parseOffboardingFetchJson<{
        report?: OffboardingUserTasksPdfInput;
        error?: string;
      }>(res);
      if (!res.ok || !data.report) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      if (data.report.tasks.length === 0) {
        throw new Error(
          "No tasks found for this user. Run Get My Tasks first, or import prompts into the local library.",
        );
      }
      downloadOffboardingUserTasksPdf(data.report);
    } catch (exportError) {
      const message =
        exportError instanceof Error
          ? exportError.message
          : "Failed to export tasks PDF";
      setError(message);
      onError?.(message);
    } finally {
      setLoading(false);
    }
  }

  useImperativeHandle(ref, () => ({ exportPdf: () => void handleExport() }), [
    user,
    onError,
  ]);

  return (
    <div>
      {!hideTrigger ? (
        <button
          type="button"
          disabled={!user.userId || loading}
          onClick={() => void handleExport()}
          className="rounded-full border border-violet-800/70 bg-violet-950/30 px-3 py-1.5 text-xs font-medium text-violet-100 transition hover:border-violet-500/80 disabled:cursor-not-allowed disabled:opacity-50"
          title="Printable PDF of all tasks (prompt, environment, lifecycle, QA reviewed, created date). Uses your Fleet session cookie from Get My Tasks to load prompt text."
        >
          {loading ? "Building PDF…" : "Export tasks PDF"}
        </button>
      ) : null}
      {!hideTrigger && error ? (
        <p className="mt-1 max-w-xs text-xs text-rose-200" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
});
