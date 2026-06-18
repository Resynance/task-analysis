import Link from "next/link";
import { WriterQualityAnalysisPanel } from "@/components/writer-quality-analysis-panel";
import {
  buildWriterQualityAnalysisReport,
  defaultWriterQualityArchivePathForUi,
} from "@/lib/writer-quality-analysis";
import { loadSeniorReviewFlagsOffboardingPresence } from "@/lib/senior-review-flags-offboarding-presence";
import { prisma } from "@/lib/prisma";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Writer Quality and Analysis",
};

export default async function WriterQualityAnalysisPage() {
  const [built, offboardingPresence] = await Promise.all([
    buildWriterQualityAnalysisReport(prisma),
    loadSeniorReviewFlagsOffboardingPresence(prisma),
  ]);
  const report = built.ok ? built.report : null;
  const loadError = built.ok ? null : built.error;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-10 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          <Link
            href="/special-projects"
            className="text-zinc-500 transition hover:text-amber-200/90"
          >
            Special projects
          </Link>
          <span className="mx-2 text-zinc-700">/</span>
          <span>Writer Quality and Analysis</span>
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Writer Quality and Analysis
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Flagged writers from <code className="text-zinc-500">#writer-quality-alerts</code>{" "}
          (past 7 days), matched to Fleet users and their recent tasks in this app.
        </p>
      </header>

      <WriterQualityAnalysisPanel
        report={report}
        loadError={loadError}
        archivePathDisplay={defaultWriterQualityArchivePathForUi()}
        offboardingPresence={offboardingPresence.task_writers}
      />
    </div>
  );
}
