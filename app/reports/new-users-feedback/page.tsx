import { NewUsersFeedbackReportPanel } from "@/components/new-users-feedback-report-panel";
import { NewUsersProjectFilter } from "@/components/new-users-project-filter";
import { ReportsSubnav } from "@/components/reports-subnav";
import { buildNewUsersFeedbackReport } from "@/lib/new-users-feedback-report";
import {
  newUsersReportProjectLabel,
  parseNewUsersReportSearchParams,
} from "@/lib/new-users-report";
import { prisma } from "@/lib/prisma";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function NewUsersFeedbackReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const projectFilter = parseNewUsersReportSearchParams(sp);
  const report = await buildNewUsersFeedbackReport(prisma, { project: projectFilter });
  const projectScopeLabel = newUsersReportProjectLabel(report.projectFilter);

  const dataReady =
    report.cohortSource === "fleet-export"
      ? report.fleetExportExists
      : report.onboardCsvExists;

  return (
    <>
      <ReportsSubnav active="new-users-feedback" />
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-5 py-10">
        <header className="border-b border-zinc-800/80 pb-8">
          <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
            Reports / New users · QA feedback
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
            New writer QA feedback
          </h1>
          <p className="mt-3 max-w-3xl text-zinc-400">
            All QA feedback on tasks by writers who joined in the last {report.maxJoinDays} days,
            across every task lifecycle. Join dates from the Fleet team export{" "}
            <code className="text-zinc-500">{report.fleetExportRelativePath}</code>
            {report.projectFilter !== "all" ? (
              <>
                {" "}
                · scoped to{" "}
                <strong className="font-medium text-zinc-300">{projectScopeLabel}</strong>
              </>
            ) : null}
            . Use coaching analysis to improve how reviewers write feedback for this cohort. See
            also{" "}
            <Link
              href="/reports/new-users"
              className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
            >
              New users task quality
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
              <code className="text-amber-200/90">{report.onboardCsvRelativePath}</code>, then
              refresh.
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
                  basePath="/reports/new-users-feedback"
                  projectFilter={report.projectFilter}
                  projectOptions={report.projectOptions}
                />
              </div>
              {report.projectFilter !== "all" ? (
                <p className="mt-3 text-sm text-zinc-500">
                  Feedback is limited to tasks in{" "}
                  <span className="text-zinc-300">{projectScopeLabel}</span>. Writers without
                  tasks in this project still appear with zero feedback.
                </p>
              ) : null}
            </section>
            <NewUsersFeedbackReportPanel report={report} />
          </>
        )}
      </div>
    </>
  );
}
