"use client";

import { useState } from "react";
import {
  similarityCheckProjectReportHref,
  similarityCheckProjectReportPrintHref,
  type PromptSimilarityScope,
} from "@/lib/prompt-similarity-check-url";
import type { ProjectFilter } from "@/lib/task-project";

type Props = {
  project: ProjectFilter;
  scope: PromptSimilarityScope;
  minPercent: number;
  includeTryouts: boolean;
  className?: string;
};

export function PromptSimilarityPdfExport({
  project,
  scope,
  minPercent,
  includeTryouts,
  className = "",
}: Props) {
  const [error, setError] = useState<string | null>(null);

  const reportHref = similarityCheckProjectReportHref({
    project,
    scope,
    minPercent,
    includeTryouts,
  });

  const printHref = similarityCheckProjectReportPrintHref({
    project,
    scope,
    minPercent,
    includeTryouts,
    autoprint: true,
  });

  function openReport(autoprint: boolean) {
    setError(null);
    const href = autoprint ? printHref : reportHref;
    const w = window.open(href, "_blank", "noopener,noreferrer");
    if (!w) {
      setError("Pop-up blocked. Allow pop-ups or open the report page from the link.");
    }
  }

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => openReport(true)}
          className="rounded-lg border border-amber-800/70 bg-amber-950/20 px-3 py-2 text-sm text-amber-100/90 transition hover:border-amber-600/80 hover:bg-amber-900/25"
        >
          Export project PDF report
        </button>
        <a
          href={reportHref}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-zinc-500 underline-offset-2 hover:text-amber-200/90 hover:underline"
        >
          Open report page
        </a>
      </div>
      {error ? (
        <p className="mt-2 text-sm text-red-400" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
