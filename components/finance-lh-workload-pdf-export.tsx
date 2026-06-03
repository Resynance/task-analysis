"use client";

import { useState } from "react";
import type { FinanceLhWorkloadReport } from "@/lib/finance-lh-workload-report";
import { downloadFinanceLhWorkloadPdf } from "@/lib/finance-lh-workload-pdf";

export function FinanceLhWorkloadPdfExport({
  report,
}: {
  report: FinanceLhWorkloadReport;
}) {
  const [error, setError] = useState<string | null>(null);

  function handleExport(): void {
    setError(null);
    try {
      downloadFinanceLhWorkloadPdf(report);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not export PDF report.");
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={handleExport}
        className="rounded-xl border border-sky-700/70 bg-sky-950/30 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-900/40"
      >
        Export PDF report
      </button>
      {error ? (
        <p className="max-w-xs text-xs text-red-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
