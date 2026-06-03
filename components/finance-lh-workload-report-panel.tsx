import type { FinanceLhWorkloadReport } from "@/lib/finance-lh-workload-report";
import { FinanceLhWorkloadPdfExport } from "@/components/finance-lh-workload-pdf-export";

function MetricCard(props: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 px-4 py-3">
      <p className="text-[10px] uppercase tracking-[0.16em] text-zinc-500">
        {props.label}
      </p>
      <p className="mt-1 text-xl font-semibold text-zinc-100">{props.value}</p>
      {props.sub ? <p className="mt-1 text-xs text-zinc-500">{props.sub}</p> : null}
    </div>
  );
}

function DataTable(props: {
  headers: string[];
  rows: string[][];
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-800/90">
      <table className="w-full min-w-[480px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-xs uppercase tracking-wide text-zinc-500">
            {props.headers.map((header) => (
              <th key={header} className="px-4 py-2 font-medium">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-zinc-200">
          {props.rows.map((row, index) => (
            <tr
              key={index}
              className="border-b border-zinc-800/50 last:border-0"
            >
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="px-4 py-2 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FinanceLhWorkloadReportPanel({
  report,
}: {
  report: FinanceLhWorkloadReport;
}) {
  const compareRows = [
    [
      "Tasks",
      String(report.created.totalTasks),
      `${report.production.totalTasks} (${report.prodPctOfCreated}%)`,
    ],
    [
      "Authors",
      String(report.created.uniqueAuthors),
      String(report.production.uniqueAuthors),
    ],
    [
      "Top author share",
      `${report.created.topAuthorPct}%`,
      `${report.production.topAuthorPct}%`,
    ],
    [
      "Top 10 share",
      `${report.created.top10Pct}%`,
      `${report.production.top10Pct}%`,
    ],
    ["Gini", String(report.created.gini), String(report.production.gini)],
  ];

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <p className="max-w-3xl text-sm leading-relaxed text-zinc-300">
          {report.takeaway}
        </p>
        <FinanceLhWorkloadPdfExport report={report} />
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Created tasks"
          value={String(report.created.totalTasks)}
        />
        <MetricCard
          label="Production tasks"
          value={String(report.production.totalTasks)}
          sub={`${report.prodPctOfCreated}% of created`}
        />
        <MetricCard
          label="Authors (created)"
          value={String(report.created.uniqueAuthors)}
        />
        <MetricCard
          label="No production yet"
          value={String(report.created.authorsWithNoProduction)}
          sub="created in window only"
        />
      </div>

      <section>
        <h2 className="text-lg font-semibold text-zinc-100">Created vs production</h2>
        <DataTable
          headers={["Metric", "All created", "Production"]}
          rows={compareRows}
        />
      </section>

      <section>
        <h2 className="text-lg font-semibold text-zinc-100">Lifecycle mix</h2>
        <DataTable
          headers={["Status", "Tasks", "%"]}
          rows={report.created.lifecycle.map((row) => [
            row.status,
            String(row.count),
            `${row.pct}%`,
          ])}
        />
      </section>

      <section>
        <h2 className="text-lg font-semibold text-zinc-100">
          Top authors (created → production)
        </h2>
        <DataTable
          headers={["Author", "Created", "Production", "Conversion"]}
          rows={report.topAuthorsCrosswalk.map((row) => [
            row.label,
            String(row.created),
            String(row.production),
            row.productionRatePct == null ? "—" : `${row.productionRatePct}%`,
          ])}
        />
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="mb-3 text-lg font-semibold text-zinc-100">
            Tiers — all created
          </h2>
          <DataTable
            headers={["Tier", "Tasks", "%"]}
            rows={report.created.tiers.map((row) => [
              row.label,
              String(row.tasks),
              `${row.pctOfVolume}%`,
            ])}
          />
        </div>
        <div>
          <h2 className="mb-3 text-lg font-semibold text-zinc-100">
            Tiers — production
          </h2>
          <DataTable
            headers={["Tier", "Tasks", "%"]}
            rows={report.production.tiers.map((row) => [
              row.label,
              String(row.tasks),
              `${row.pctOfVolume}%`,
            ])}
          />
        </div>
      </section>
    </div>
  );
}
