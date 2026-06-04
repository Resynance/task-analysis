"use client";

import { forwardRef, useImperativeHandle, useState } from "react";
import {
  downloadOffboardingQaProvidedFeedbackPdf,
  type OffboardingQaProvidedFeedbackPdfInput,
} from "@/lib/offboarding-qa-provided-feedback-pdf";
import { OFFBOARDING_FLEET_COOKIE_STORAGE_KEY } from "@/lib/offboarding-review-fleet-cookie";
import { parseOffboardingFetchJson } from "@/lib/offboarding-review-fetch";
import type { OffboardingReviewPerson } from "@/lib/offboarding-review-shared";

type Props = {
  user: OffboardingReviewPerson;
  hideTrigger?: boolean;
  onError?: (message: string) => void;
};

export type OffboardingReviewExportFeedbackPdfHandle = {
  exportPdf: () => void;
};

export const OffboardingReviewExportFeedbackPdf = forwardRef<
  OffboardingReviewExportFeedbackPdfHandle,
  Props
>(function OffboardingReviewExportFeedbackPdf(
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
      const data = await parseOffboardingFetchJson<{
        report?: OffboardingQaProvidedFeedbackPdfInput;
        error?: string;
      }>(res);
      if (!res.ok || !data.report) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      if (data.report.feedback.length === 0) {
        throw new Error(
          "No QA feedback found for this user. Run Get My Feedback first.",
        );
      }
      downloadOffboardingQaProvidedFeedbackPdf(data.report);
    } catch (exportError) {
      const message =
        exportError instanceof Error
          ? exportError.message
          : "Failed to export QA feedback PDF";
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
          title="Printable PDF of all QA feedback this reviewer authored on others' tasks. Includes task prompts and whether another reviewer left feedback afterward (requires Fleet session cookie)."
        >
          {loading ? "Building PDF…" : "Export feedback PDF"}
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
