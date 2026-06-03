import { PassAtKReportPanel } from "@/components/pass-at-k-report-panel";
import { ReportsSubnav } from "@/components/reports-subnav";
import { NewUsersProjectFilter } from "@/components/new-users-project-filter";
import {
  buildPassAtKReport,
  parsePassAtKLifecycleFilter,
} from "@/lib/pass-at-k-report";
import { prisma } from "@/lib/prisma";
import type { RecentOnboardsProjectOption } from "@/lib/recent-onboards-analysis";
import {
  buildProjectFilterOptionsFromRows,
  getProjectFilterShortLabel,
  parseProjectFilter,
  serializeProjectQueryValue,
} from "@/lib/task-project";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function PassAtKReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const projectFilter = parseProjectFilter(sp);
  const lifecycleFilter = parsePassAtKLifecycleFilter(sp);

  const scopeRows = await prisma.prompt.findMany({
    select: { projectKey: true, envKey: true },
  });
  const projectOptions: RecentOnboardsProjectOption[] = buildProjectFilterOptionsFromRows(
    scopeRows,
  )
    .filter((p) => p !== "all")
    .map((value) => ({
      value,
      label: getProjectFilterShortLabel(value),
      count: 0,
    }));

  const report = await buildPassAtKReport(prisma, {
    projectFilter,
    lifecycleFilter,
  });

  const projectLabel = getProjectFilterShortLabel(report.projectFilter);
  const lifecycleParams = new URLSearchParams();
  if (projectFilter !== "all") {
    lifecycleParams.set("project", serializeProjectQueryValue(projectFilter));
  }
  if (lifecycleFilter !== "production") {
    lifecycleParams.set("lifecycle", "production");
  }
  const lifecycleHref = `/reports/pass-at-k?${lifecycleParams.toString()}`;

  return (
    <>
      <ReportsSubnav active="pass-at-k" />
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-5 py-10">
        <header className="border-b border-zinc-800/80 pb-8">
          <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
            Reports / Pass@k
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
            Pass@k scores
          </h1>
          <p className="mt-3 max-w-3xl text-zinc-400">
            Difficulty score per prompt (1 − Fleet pass rate): lower means fewer agent passes.
            Sync from Supabase via{" "}
            <code className="text-zinc-500">npm run fleet:pass-at-k -- --sync-db</code>.
            Raw Fleet pass rate is kept in{" "}
            <code className="text-zinc-500">extra.pass_at_k_fleet_pass_rate</code>.
          </p>
          <p className="mt-3 text-sm">
            <Link
              href="/reports"
              className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
            >
              ← All reports
            </Link>
          </p>
        </header>

        <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
            Scope
          </h2>
          <div className="mt-3 max-w-sm">
            <NewUsersProjectFilter
              projectFilter={report.projectFilter}
              projectOptions={projectOptions}
              basePath="/reports/pass-at-k"
            />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span className="text-sm text-zinc-500">Lifecycle:</span>
            <Link
              href={lifecycleHref}
              className={`rounded-full border px-3 py-1.5 text-sm transition ${
                lifecycleFilter === "production"
                  ? "border-emerald-700/80 bg-emerald-900/20 text-emerald-200"
                  : "border-zinc-700 text-zinc-400 hover:border-zinc-600"
              }`}
            >
              {lifecycleFilter === "production"
                ? "Show all lifecycles"
                : "Production only"}
            </Link>
          </div>
          {report.projectFilter !== "all" ? (
            <p className="mt-3 text-sm text-zinc-500">
              Showing prompts in <span className="text-zinc-300">{projectLabel}</span>.
            </p>
          ) : null}
        </section>

        <PassAtKReportPanel report={report} />
      </div>
    </>
  );
}
