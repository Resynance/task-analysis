import { NewUsersReportPanel } from "@/components/new-users-report-panel";
import { ReportsSubnav } from "@/components/reports-subnav";
import { NewUsersProjectFilter } from "@/components/new-users-project-filter";
import {
  buildNewUsersReport,
  newUsersReportProjectLabel,
  parseNewUsersReportSearchParams,
} from "@/lib/new-users-report";
import { filterGuidelinesForUi } from "@/lib/guideline-scope";
import { listNewUsersCohortGuidelineRefs } from "@/lib/new-users-themes";
import { prisma } from "@/lib/prisma";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function NewUsersReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const projectFilter = parseNewUsersReportSearchParams(sp);
  const report = await buildNewUsersReport(prisma, { project: projectFilter });
  const projectScopeLabel = newUsersReportProjectLabel(report.projectFilter);

  const allGuidelines = filterGuidelinesForUi(
    await prisma.guideline.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  );
  const cohortPromptIds = [
    ...report.strongTaskSamples.map((s) => s.id),
    ...report.weakTaskSamples.map((s) => s.id),
  ];
  const cohortGuidelineRefs = await listNewUsersCohortGuidelineRefs(
    prisma,
    cohortPromptIds,
  );
  const cohortGuidelineIdSet = new Set(cohortGuidelineRefs.map((g) => g.id));

  const dataReady =
    report.cohortSource === "fleet-export"
      ? report.fleetExportExists
      : report.onboardCsvExists;

  return (
    <>
      <ReportsSubnav active="new-users" />
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-5 py-10">
        <header className="border-b border-zinc-800/80 pb-8">
          <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
            Reports / New users
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
            New writer onboarding report
          </h1>
          <p className="mt-3 max-w-3xl text-zinc-400">
            Writers who joined in the last {report.maxJoinDays} days, with join dates from the
            Fleet team export{" "}
            <code className="text-zinc-500">{report.fleetExportRelativePath}</code>, task counts
            from imported prompts
            {report.projectFilter !== "all" ? (
              <>
                {" "}
                scoped to <strong className="font-medium text-zinc-300">{projectScopeLabel}</strong>
              </>
            ) : null}
            , and LLM coaching on what strong vs weaker tasks do differently.
            Same scoring pipeline
            as{" "}
            <Link
              href="/special-projects/recent-onboards"
              className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
            >
              Recent onboard task quality
            </Link>
            .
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

        {!dataReady ? (
          <section className="rounded-2xl border border-amber-800/50 bg-amber-950/20 p-5 text-sm text-amber-100/90">
            <p className="font-medium">Fleet user export not found</p>
            <p className="mt-2 text-amber-100/80">
              Run{" "}
              <code className="text-amber-200/90">tooling/fetch-fleet-users.py --members-only</code>{" "}
              and write{" "}
              <code className="text-amber-200/90">{report.fleetExportRelativePath}</code>, or add
              an onboard CSV at{" "}
              <code className="text-amber-200/90">{report.onboardCsvRelativePath}</code> with an{" "}
              <code className="text-amber-200/90">email</code> column (optional{" "}
              <code className="text-amber-200/90">date_joined_raw</code>), then refresh.
            </p>
          </section>
        ) : (
          <>
            <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
                Scope
              </h2>
              <div className="mt-3 max-w-sm">
                <NewUsersProjectFilter
                  projectFilter={report.projectFilter}
                  projectOptions={report.projectOptions}
                />
              </div>
              {report.projectFilter !== "all" ? (
                <p className="mt-3 text-sm text-zinc-500">
                  Task counts, rubric mix, and coaching samples are limited to{" "}
                  <span className="text-zinc-300">{projectScopeLabel}</span>. Writers without
                  tasks in this project still appear with zero counts.
                </p>
              ) : null}
            </section>
            <NewUsersReportPanel
              report={report}
              guidelines={allGuidelines}
              defaultGuidelineIds={cohortGuidelineRefs.map((g) => g.id)}
              cohortGuidelineIdSet={[...cohortGuidelineIdSet]}
            />
          </>
        )}
      </div>
    </>
  );
}
