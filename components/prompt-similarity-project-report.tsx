import type {
  PromptSimilarityProjectReport,
  PromptSimilarityProjectReportSection,
} from "@/lib/prompt-similarity-check";
import { isValidAuthorDisplayName } from "@/lib/author-display";

function AuthorContactPrint({
  email,
  name,
}: {
  email: string | null;
  name: string | null;
}) {
  const showName =
    isValidAuthorDisplayName(name) &&
    (!email || name!.toLowerCase() !== email.toLowerCase());

  return (
    <span>
      {email?.includes("@") ? email : showName ? name : "Unknown author"}
      {showName && email ? (
        <span className="report-muted block text-zinc-500">{name}</span>
      ) : null}
    </span>
  );
}

function ReportSection({
  section,
  scope,
}: {
  section: PromptSimilarityProjectReportSection;
  scope: PromptSimilarityProjectReport["scope"];
}) {
  const r = section.result;

  return (
    <section className="report-section report-env-section rounded-2xl border border-zinc-800 bg-zinc-950/35 p-5">
      <h2 className="text-lg font-semibold text-zinc-100">{section.envLabel}</h2>
      <dl className="report-stats-grid mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="report-muted text-zinc-500">Production</dt>
          <dd>{r.scopeDiagnostics.matchProductionCount}</dd>
        </div>
        <div>
          <dt className="report-muted text-zinc-500">Compared</dt>
          <dd>{r.promptCount}</dd>
        </div>
        <div>
          <dt className="report-muted text-zinc-500">Comparable</dt>
          <dd>{r.comparablePromptCount}</dd>
        </div>
        <div>
          <dt className="report-muted text-zinc-500">Pairs ≥ {r.minJaccardPercent}%</dt>
          <dd>{r.pairCount}</dd>
        </div>
      </dl>

      {r.pairCount === 0 ? (
        <p className="report-muted mt-3 text-sm text-zinc-500">
          No pairs met the threshold.
          {r.maxOverlapPercent != null
            ? ` Highest overlap was ${r.maxOverlapPercent}%.`
            : null}
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="report-table min-w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="py-2 pr-3">Overlap</th>
                <th className="py-2 pr-3">Task A</th>
                <th className="py-2 pr-3">Task B</th>
                {scope === "environment" ? (
                  <th className="py-2 pr-3">Authors</th>
                ) : null}
                <th className="col-preview py-2 pr-3">Preview A</th>
                <th className="col-preview py-2 pr-3">Preview B</th>
              </tr>
            </thead>
            <tbody>
              {r.pairs.map((pair) => (
                <tr
                  key={`${pair.promptAId}-${pair.promptBId}`}
                  className="border-t border-zinc-800 align-top"
                >
                  <td className="py-2 pr-3 font-[family-name:var(--font-mono)]">
                    {pair.jaccardPercent}%
                  </td>
                  <td className="col-mono py-2 pr-3 font-[family-name:var(--font-mono)] text-xs">
                    {pair.sourceKeyA ?? pair.promptAId}
                  </td>
                  <td className="col-mono py-2 pr-3 font-[family-name:var(--font-mono)] text-xs">
                    {pair.sourceKeyB ?? pair.promptBId}
                  </td>
                  {scope === "environment" ? (
                    <td className="py-2 pr-3 text-xs">
                      {pair.authorKeyA === pair.authorKeyB ? (
                        <AuthorContactPrint
                          email={pair.authorEmailA}
                          name={pair.authorNameA}
                        />
                      ) : (
                        <div className="space-y-1">
                          <span>
                            A:{" "}
                            <AuthorContactPrint
                              email={pair.authorEmailA}
                              name={pair.authorNameA}
                            />
                          </span>
                          <span>
                            B:{" "}
                            <AuthorContactPrint
                              email={pair.authorEmailB}
                              name={pair.authorNameB}
                            />
                          </span>
                        </div>
                      )}
                    </td>
                  ) : null}
                  <td className="col-preview max-w-xs py-2 pr-3 text-xs text-zinc-500">
                    {pair.previewA}
                  </td>
                  <td className="col-preview max-w-xs py-2 pr-3 text-xs text-zinc-500">
                    {pair.previewB}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function PromptSimilarityProjectReportView({
  report,
}: {
  report: PromptSimilarityProjectReport;
}) {
  return (
    <div className="flex flex-col gap-8">
      <section className="report-section rounded-2xl border border-zinc-800 bg-zinc-950/35 p-5">
        <h2 className="text-lg font-semibold text-zinc-100">Overview by environment</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="report-table w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="py-2 pr-4">Environment</th>
                <th className="py-2 pr-4">Production</th>
                <th className="py-2 pr-4">Compared</th>
                <th className="py-2 pr-4">Pairs ≥ {report.minJaccardPercent}%</th>
                <th className="py-2 pr-4">Max overlap</th>
              </tr>
            </thead>
            <tbody>
              {report.sections.map((section) => (
                <tr key={section.envLabel} className="border-t border-zinc-800">
                  <td className="py-2 pr-4">{section.envLabel}</td>
                  <td className="py-2 pr-4">
                    {section.result.scopeDiagnostics.matchProductionCount}
                  </td>
                  <td className="py-2 pr-4">{section.result.promptCount}</td>
                  <td className="py-2 pr-4">{section.result.pairCount}</td>
                  <td className="py-2 pr-4">
                    {section.result.maxOverlapPercent != null
                      ? `${section.result.maxOverlapPercent}%`
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {report.sections.map((section) => (
        <ReportSection
          key={section.envLabel}
          section={section}
          scope={report.scope}
        />
      ))}
    </div>
  );
}
