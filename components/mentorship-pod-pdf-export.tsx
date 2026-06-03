"use client";

import { useState } from "react";
import type { MentorshipPodReportData } from "@/lib/mentorship-pod-report-types";
import { openMentorshipPodReportPdf } from "@/lib/mentorship-pod-report-pdf";

export function MentorshipPodPdfExport(props: { podId: string; podName: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleExport() {
    setError(null);
    setPending(true);
    try {
      const res = await fetch(`/api/mentorship/${encodeURIComponent(props.podId)}/report`);
      const body = (await res.json()) as MentorshipPodReportData | { error?: string };
      if (!res.ok) {
        throw new Error(
          "error" in body && body.error ? body.error : `Report failed (${res.status})`,
        );
      }
      openMentorshipPodReportPdf({ data: body as MentorshipPodReportData });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => void handleExport()}
        disabled={pending}
        className="rounded-lg border border-zinc-600 px-3 py-2 text-sm text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-900/60 disabled:opacity-60"
      >
        {pending ? "Preparing PDF…" : "Export PDF report"}
      </button>
      {error ? (
        <p className="max-w-xs text-right text-xs text-rose-300/90" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
