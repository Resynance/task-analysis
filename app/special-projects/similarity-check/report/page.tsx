import Link from "next/link";
import type { Metadata } from "next";
import "../similarity-report-print.css";
import { PrintReportButton } from "@/components/print-report-button";
import { PromptSimilarityProjectReportView } from "@/components/prompt-similarity-project-report";
import { PromptSimilarityReportAutoprint } from "@/components/prompt-similarity-report-autoprint";
import { prisma } from "@/lib/prisma";
import { loadPromptSimilarityProjectReport } from "@/lib/prompt-similarity-check";
import {
  similarityCheckProjectReportHref,
  similarityCheckProjectReportPrintHref,
} from "@/lib/prompt-similarity-check-url";
import { getSpecialProjectUiLabels } from "@/lib/special-project-labels";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Prompt similarity — project PDF report",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function similarityCheckBackHref(
  searchParams: Record<string, string | string[] | undefined>,
): string {
  const params = new URLSearchParams();
  for (const key of ["project", "env", "scope", "min", "includeTryouts"] as const) {
    const v = searchParams[key];
    if (typeof v === "string" && v.trim()) {
      params.set(key, v.trim());
    }
  }
  const qs = params.toString();
  return qs
    ? `/special-projects/similarity-check?${qs}`
    : "/special-projects/similarity-check";
}

export default async function SimilarityCheckReportPage({ searchParams }: PageProps) {
  const spLabels = getSpecialProjectUiLabels();
  const params = await searchParams;
  const userProfiles = loadUserLookupProfiles();
  const report = await loadPromptSimilarityProjectReport(prisma, params, userProfiles);

  if (!report) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-14 text-zinc-300">
        <h1 className="text-xl font-semibold text-zinc-100">Project report unavailable</h1>
        <p className="mt-3 text-sm text-zinc-400">
          Choose a project on the similarity check page, then export the project PDF report.
        </p>
        <p className="mt-4">
          <Link
            href="/special-projects/similarity-check"
            className="text-amber-200/90 underline-offset-4 hover:underline"
          >
            Back to similarity check
          </Link>
        </p>
      </div>
    );
  }

  const reportSelfHref = similarityCheckProjectReportHref({
    project: report.projectFilter,
    scope: report.scope,
    minPercent: report.minJaccardPercent,
    includeTryouts: report.includeTryouts,
  });
  const printHref = similarityCheckProjectReportPrintHref({
    project: report.projectFilter,
    scope: report.scope,
    minPercent: report.minJaccardPercent,
    includeTryouts: report.includeTryouts,
    autoprint: true,
  });

  return (
    <div className="similarity-report-print insights-report-print report-page mx-auto flex max-w-5xl flex-col gap-8 px-5 py-10 text-zinc-100">
      <PromptSimilarityReportAutoprint enabled={false} />
      <style>{`
        @page { margin: 0.55in; }
        .report-table { border-collapse: collapse; }
        @media print {
          html,
          body,
          body > div,
          main {
            background: #ffffff !important;
            color: #111827 !important;
          }
          body > div > header { display: none !important; }
          main { min-height: 0 !important; }
          .report-page {
            display: block !important;
            visibility: visible !important;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: none !important;
            padding: 0 !important;
            color: #111827 !important;
            background: #ffffff !important;
          }
          .report-page,
          .report-page * {
            visibility: visible !important;
            color: #111827 !important;
            text-shadow: none !important;
            box-shadow: none !important;
          }
          .report-section {
            border-color: #d4d4d8 !important;
            background: #ffffff !important;
          }
          .report-muted,
          .report-page .report-muted,
          .report-page .report-muted * {
            color: #52525b !important;
          }
          .report-table th,
          .report-table td,
          .report-table tr,
          .report-page li,
          .report-page ul {
            border-color: #d4d4d8 !important;
          }
          .no-print { display: none !important; }
          a { color: inherit !important; text-decoration: none !important; }
        }
      `}</style>

      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
        <Link
          href={similarityCheckBackHref(params)}
          className="text-sm text-zinc-500 underline-offset-2 hover:text-amber-200/90 hover:underline"
        >
          Back to similarity check
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={printHref}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-amber-800/70 bg-amber-950/20 px-3 py-2 text-sm text-amber-100/90 transition hover:border-amber-600/80"
          >
            Print-optimized export
          </a>
          <PrintReportButton />
        </div>
      </div>

      <p className="print-hint no-print rounded-lg border border-zinc-800 bg-zinc-950/50 px-4 py-3 text-sm text-zinc-400">
        For a clean PDF, use <strong className="font-medium text-zinc-200">Print-optimized export</strong>.
        In the print dialog, turn off <strong className="font-medium text-zinc-200">Headers and footers</strong> so
        the localhost URL does not appear on every page.
      </p>

      <header className="border-b border-zinc-800 pb-6">
        <p className="report-eyebrow font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          {spLabels.projectsEyebrowLabel} / Similarity check
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          {report.projectLabel} — similarity report
        </h1>
        <p className="report-muted mt-3 text-sm text-zinc-400">
          {report.scopeLabel} · minimum overlap {report.minJaccardPercent}% ·{" "}
          {report.includeTryouts
            ? "tryouts imports included"
            : "tryouts imports excluded"}
          · production lifecycle only
        </p>
        <p className="report-muted mt-1 text-xs text-zinc-500">
          Generated {new Date(report.generatedAtIso).toLocaleString()} ·{" "}
          {report.sections.length} environment
          {report.sections.length === 1 ? "" : "s"}
        </p>
        <p className="no-print mt-3 text-xs text-zinc-600">
          <Link href={reportSelfHref} className="hover:text-amber-200/90 hover:underline">
            Permalink to this report
          </Link>
        </p>
      </header>

      {report.sections.length === 0 ? (
        <p className="text-sm text-zinc-400">
          No environments with prompts found for this project.
        </p>
      ) : (
        <PromptSimilarityProjectReportView report={report} />
      )}
    </div>
  );
}
