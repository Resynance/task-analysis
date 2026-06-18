"use client";

import { useState } from "react";
import {
  normalizeDiscardedTaskWritersReport,
  type DiscardedTaskWritersReport,
} from "@/lib/discarded-task-writers-types";
import { openDiscardedTaskWritersPdf } from "@/lib/discarded-task-writers-pdf";

export function DiscardedTaskWritersPdfExport({
  report: rawReport,
}: {
  report: DiscardedTaskWritersReport;
}) {
  const report = normalizeDiscardedTaskWritersReport(rawReport);
  const [error, setError] = useState<string | null>(null);
  const canExport =
    report.discardedWriters.length > 0 || report.highRevisionWriters.length > 0;

  function handleExport(): void {
    if (!canExport) return;
    setError(null);
    try {
      openDiscardedTaskWritersPdf({ report });
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? exportError.message
          : "Could not export PDF report.",
      );
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleExport}
        disabled={!canExport}
        className="rounded-lg border border-sky-800/70 bg-sky-950/30 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-900/40 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Export PDF report
      </button>
      {!canExport ? (
        <p className="basis-full text-xs text-zinc-500">
          No writers to export for the current project and window.
        </p>
      ) : null}
      {error ? (
        <p className="basis-full text-xs text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
