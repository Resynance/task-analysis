import { FinanceLhWorkloadReportPanel } from "@/components/finance-lh-workload-report-panel";
import { ReportsSubnav } from "@/components/reports-subnav";
import {
  buildFinanceLhWorkloadReport,
  FINANCE_LH_WORKLOAD_DEFAULT_CUTOFF,
} from "@/lib/finance-lh-workload-report";
import { prisma } from "@/lib/prisma";
import { loadUserDisplayNames } from "@/lib/users-lookup";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Finance long horizon · Workload distribution",
};

export default async function FinanceLongHorizonWorkloadReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const cutoffRaw = typeof sp.cutoff === "string" ? sp.cutoff : undefined;
  const cutoffDate =
    cutoffRaw && /^\d{4}-\d{2}-\d{2}$/.test(cutoffRaw)
      ? cutoffRaw
      : FINANCE_LH_WORKLOAD_DEFAULT_CUTOFF;

  const report = await buildFinanceLhWorkloadReport(prisma, {
    cutoffDate,
    nameByUserId: loadUserDisplayNames(),
  });

  return (
    <>
      <ReportsSubnav active="finance-long-horizon-workload" />
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-10">
        <header className="border-b border-zinc-800/80 pb-6">
          <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
            Reports
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-zinc-50">
            Finance-lh workload distribution
          </h1>
          <p className="mt-3 max-w-3xl text-zinc-400">
            Author workload on <code className="text-zinc-500">finance-lh</code>{" "}
            since <span className="text-zinc-300">{cutoffDate}</span>, comparing all
            created tasks with those that reached{" "}
            <code className="text-zinc-500">production</code>.
          </p>
        </header>

        <FinanceLhWorkloadReportPanel report={report} />
      </div>
    </>
  );
}
