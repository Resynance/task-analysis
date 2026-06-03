import { ProjectLifecycleByEnvReportPanel } from "@/components/project-lifecycle-by-env-report-panel";
import { ReportsSubnav } from "@/components/reports-subnav";
import {
  buildProjectLifecycleByEnvReport,
  FINANCE_LONG_HORIZON_PROJECT,
} from "@/lib/project-lifecycle-by-env-report";
import { prisma } from "@/lib/prisma";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Finance long horizon · Lifecycle by environment",
};

export default async function FinanceLongHorizonLifecycleReportPage() {
  const report = await buildProjectLifecycleByEnvReport(
    prisma,
    FINANCE_LONG_HORIZON_PROJECT,
  );

  return (
    <>
      <ReportsSubnav active="finance-long-horizon-lifecycle" />
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-10">
        <header className="border-b border-zinc-800/80 pb-6">
          <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
            Reports
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-zinc-50">
            Lifecycle by environment
          </h1>
          <p className="mt-3 max-w-3xl text-zinc-400">
            Task counts per <code className="text-zinc-500">task_lifecycle_status</code> for each
            evaluation environment in the{" "}
            <span className="text-zinc-300">finance_long_horizon</span> import.
          </p>
        </header>

        <ProjectLifecycleByEnvReportPanel report={report} />
      </div>
    </>
  );
}
