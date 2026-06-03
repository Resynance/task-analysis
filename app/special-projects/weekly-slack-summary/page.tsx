import Link from "next/link";
import { WeeklySlackSummaryPanel } from "@/components/weekly-slack-summary-panel";
import { prisma } from "@/lib/prisma";
import { parseWeeklySlackSummaryRunReport } from "@/lib/weekly-slack-summary-saved";

export const dynamic = "force-dynamic";

export default async function WeeklySlackSummaryPage() {
  const latest = await prisma.weeklySlackSummaryRun.findFirst({
    orderBy: { createdAt: "desc" },
  });
  const report = latest
    ? parseWeeklySlackSummaryRunReport(latest.reportJson)
    : null;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          <Link
            href="/special-projects"
            className="text-zinc-500 transition hover:text-amber-200/90"
          >
            Special projects
          </Link>
          <span className="mx-2 text-zinc-700">/</span>
          <span>Weekly Slack summary</span>
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Weekly Slack summary
        </h1>
        <p className="mt-3 text-zinc-400">
          LLM digest of the past seven days in Fleet designer Slack channels, sourced from a
          local slackdump archive.
        </p>
      </header>

      <WeeklySlackSummaryPanel
        initialReport={report}
        initialRunId={latest?.id ?? null}
        initialRunAtIso={latest?.createdAt?.toISOString?.() ?? null}
      />
    </div>
  );
}
