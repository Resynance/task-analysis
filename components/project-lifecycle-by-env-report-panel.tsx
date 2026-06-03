import type { ProjectLifecycleByEnvReport } from "@/lib/project-lifecycle-by-env-report";

function lifecycleHeaderClass(key: string): string {
  if (key === "production") return "text-emerald-300/90";
  if (key === "staging") return "text-amber-200/90";
  if (key === "development") return "text-sky-300/90";
  return "text-zinc-400";
}

export function ProjectLifecycleByEnvReportPanel(props: {
  report: ProjectLifecycleByEnvReport;
}) {
  const { report } = props;

  return (
    <div className="flex flex-col gap-8">
      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
        <h2 className="text-lg font-semibold text-zinc-100">Summary</h2>
        <p className="mt-1 text-sm text-amber-200/80">Project: {report.projectLabel}</p>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">Tasks</dt>
            <dd className="mt-1 font-mono text-zinc-200">
              {report.totalTasks.toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">
              Environments
            </dt>
            <dd className="mt-1 font-mono text-zinc-200">
              {report.environments.length.toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">
              Lifecycle statuses
            </dt>
            <dd className="mt-1 font-mono text-zinc-200">
              {report.lifecycleColumns.length.toLocaleString()}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-zinc-500">
          Counts from imported prompts (<code className="text-zinc-400">task_lifecycle_status</code>{" "}
          on each task). Generated{" "}
          {new Date(report.generatedAtIso).toLocaleString("en-US", {
            dateStyle: "medium",
            timeStyle: "short",
          })}
          .
        </p>
      </section>

      <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950/50">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-900/60">
                <th
                  scope="col"
                  className="sticky left-0 z-10 bg-zinc-900/95 px-4 py-3 font-medium text-zinc-300"
                >
                  Environment
                </th>
                <th
                  scope="col"
                  className="px-3 py-3 text-right font-medium text-zinc-400"
                >
                  Total
                </th>
                {report.lifecycleColumns.map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    className={`px-3 py-3 text-right font-medium ${lifecycleHeaderClass(col.key)}`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.environments.map((row) => (
                <tr
                  key={row.envKey}
                  className="border-b border-zinc-800/80 hover:bg-zinc-900/40"
                >
                  <td className="sticky left-0 z-10 bg-zinc-950/95 px-4 py-3">
                    <div className="font-medium text-zinc-100">{row.envLabel}</div>
                    {row.envKey !== row.envLabel ? (
                      <div className="font-mono text-xs text-zinc-500">{row.envKey}</div>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-200">
                    {row.totalTasks.toLocaleString()}
                  </td>
                  {report.lifecycleColumns.map((col) => {
                    const n = row.countsByLifecycle[col.key] ?? 0;
                    return (
                      <td
                        key={col.key}
                        className={`px-3 py-3 text-right font-mono tabular-nums ${
                          n > 0 ? "text-zinc-200" : "text-zinc-600"
                        }`}
                      >
                        {n > 0 ? n.toLocaleString() : "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-zinc-700 bg-zinc-900/50 font-medium">
                <td className="sticky left-0 z-10 bg-zinc-900/95 px-4 py-3 text-zinc-200">
                  All environments
                </td>
                <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-100">
                  {report.totalTasks.toLocaleString()}
                </td>
                {report.lifecycleColumns.map((col) => {
                  const n = report.environments.reduce(
                    (sum, row) => sum + (row.countsByLifecycle[col.key] ?? 0),
                    0,
                  );
                  return (
                    <td
                      key={col.key}
                      className="px-3 py-3 text-right font-mono tabular-nums text-zinc-100"
                    >
                      {n.toLocaleString()}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
