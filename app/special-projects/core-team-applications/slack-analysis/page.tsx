import Link from "next/link";
import { CoreTeamSlackAnalysisDashboard } from "@/components/core-team-slack-analysis-dashboard";
import { loadCoreTeamApplicationsSlackArchiveStatus } from "@/lib/core-team-applications-slackdump";
import { loadCoreTeamSlackAnalysisDashboard } from "@/lib/core-team-slack-analysis";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Core team Slack analysis",
};

export default async function CoreTeamSlackAnalysisPage() {
  const [data, slackArchive] = await Promise.all([
    Promise.resolve(loadCoreTeamSlackAnalysisDashboard()),
    Promise.resolve(loadCoreTeamApplicationsSlackArchiveStatus()),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          <Link
            href="/special-projects"
            className="text-zinc-500 transition hover:text-amber-200/90"
          >
            Special projects
          </Link>
          <span className="mx-2 text-zinc-700">/</span>
          <Link
            href="/special-projects/core-team-applications"
            className="text-zinc-500 transition hover:text-amber-200/90"
          >
            Core team applications
          </Link>
          <span className="mx-2 text-zinc-700">/</span>
          <span>Slack analysis</span>
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Core team Slack analysis
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Rank everyone active in the designer Slack channels used for core team applications.
          Message and thread-reply totals per user for the last 30 days, plus optional
          per-user LLM engagement review (same analysis as core team applications).
        </p>
      </header>

      <CoreTeamSlackAnalysisDashboard initialData={data} slackArchive={slackArchive} />
    </div>
  );
}
