"use client";

import { useCallback, useState } from "react";
import {
  downloadCoreTeamApplicantReportPdf,
  type CoreTeamApplicantReportPdfInput,
} from "@/lib/core-team-applications-report-pdf";
import type { CoreTeamApplicant } from "@/lib/core-team-applications-shared";

export function CoreTeamApplicationsExportReportPdf({
  applicant,
}: {
  applicant: CoreTeamApplicant;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const exportPdf = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        "/api/special-projects/core-team-applications/report-pdf",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: applicant.userId }),
          cache: "no-store",
        },
      );
      const data = (await res.json()) as {
        report?: CoreTeamApplicantReportPdfInput;
        error?: string;
      };
      if (!res.ok || !data.report) {
        throw new Error(data.error ?? `Export failed (${res.status})`);
      }
      downloadCoreTeamApplicantReportPdf(data.report);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Export failed");
    } finally {
      setLoading(false);
    }
  }, [applicant.userId]);

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={loading}
        onClick={() => void exportPdf()}
        className="rounded-lg border border-violet-800/70 bg-violet-950/30 px-2.5 py-1 text-xs font-medium text-violet-100 transition hover:bg-violet-950/50 disabled:opacity-50"
        title="Printable PDF with task, feedback, Slack, and LLM engagement summary"
      >
        {loading ? "Building PDF…" : "Export report PDF"}
      </button>
      {error ? (
        <p className="max-w-[14rem] text-right text-[10px] text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
