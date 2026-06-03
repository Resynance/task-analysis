import Link from "next/link";
import { loadGradedAssessmentsExport } from "@/lib/fleet-graded-assessments";
import {
  FLEET_GRADED_SIMILARITY_MIN_BODY_CHARS,
  parseFleetGradedSimilarityMinPercent,
  runFleetGradedAssessmentsSimilarityCheck,
  shouldRunFleetGradedSimilarity,
} from "@/lib/fleet-graded-assessments-similarity";
import { getGradedAssessmentsJsonRelative } from "@/lib/repo-paths";
import { getSpecialProjectUiLabels } from "@/lib/special-project-labels";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function FleetGradedAssessmentsSimilarityPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const labels = getSpecialProjectUiLabels();
  const rel = getGradedAssessmentsJsonRelative();
  const data = loadGradedAssessmentsExport();
  const wantRun = shouldRunFleetGradedSimilarity(sp.run);
  const minPct = parseFleetGradedSimilarityMinPercent(sp.min);
  const result =
    wantRun && data
      ? runFleetGradedAssessmentsSimilarityCheck(data, { minJaccardPercent: minPct })
      : null;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          {labels.projectsEyebrowLabel} / Graded assessments / Similarity
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Submitted prompt similarity
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Compares <strong className="font-medium text-zinc-300">submittedPrompt</strong> text from
          the current Fleet export (
          <code className="text-zinc-500">{rel}</code>) using the same word-shingle Jaccard overlap
          as the main prompt similarity tool. Nothing runs until you submit the form below.
        </p>
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          <Link
            href="/special-projects/graded-assessments"
            className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
          >
            ← Back to graded assessments
          </Link>
          <Link
            href="/special-projects"
            className="text-zinc-500 underline-offset-4 hover:text-amber-200/90 hover:underline"
          >
            {labels.projectsHubBackLabel}
          </Link>
        </p>
      </header>

      {!data ? (
        <section className="rounded-2xl border border-amber-800/50 bg-amber-950/20 p-5 text-sm text-amber-100/90">
          <p className="font-medium">No export found</p>
          <p className="mt-2 text-amber-100/80">
            Create <code className="text-amber-200/90">{rel}</code> first (e.g.{" "}
            <code className="text-amber-200/90">npm run fleet:graded-assessments</code>), then
            return here.
          </p>
        </section>
      ) : (
        <>
          <section className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5">
            <h2 className="text-lg font-semibold text-zinc-100">Run check</h2>
            <p className="mt-2 text-sm text-zinc-400">
              {data.rowCount} row{data.rowCount === 1 ? "" : "s"} in export (exported{" "}
              {data.exportedAt}). Large exports may take a few seconds.
            </p>
            <form
              method="get"
              action="/special-projects/graded-assessments/similarity"
              className="mt-4 flex flex-wrap items-end gap-4"
            >
              <label className="flex flex-col gap-1 text-sm text-zinc-500">
                <span className="text-xs font-medium uppercase tracking-wider text-zinc-600">
                  Minimum overlap (%)
                </span>
                <input
                  type="number"
                  name="min"
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={minPct}
                  className="w-28 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-200"
                />
              </label>
              <button
                type="submit"
                name="run"
                value="1"
                className="rounded-lg border border-amber-800/60 bg-amber-950/30 px-4 py-2 text-sm font-medium text-amber-100/95 transition hover:border-amber-600/70 hover:bg-amber-950/50"
              >
                Run similarity check
              </button>
            </form>
          </section>

          {result ? (
            <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 className="text-lg font-semibold text-zinc-100">Results</h2>
                <a
                  href={`/api/special-projects/graded-assessments/similarity-export?run=1&min=${result.minJaccardPercent}`}
                  className="text-sm text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
                >
                  Download CSV (same threshold)
                </a>
              </div>
              <dl className="mt-3 grid gap-2 text-sm text-zinc-400 sm:grid-cols-2">
                <div>
                  <dt className="text-xs uppercase tracking-wider text-zinc-600">Threshold</dt>
                  <dd className="text-zinc-300">≥ {result.minJaccardPercent}% Jaccard overlap</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-zinc-600">Comparable prompts</dt>
                  <dd className="text-zinc-300">
                    {result.comparableCount} of {result.totalRows} (≥{" "}
                    {FLEET_GRADED_SIMILARITY_MIN_BODY_CHARS} chars after trim)
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-zinc-600">Pairs compared</dt>
                  <dd className="text-zinc-300">{Math.round(result.pairsCompared).toLocaleString()}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-zinc-600">Pairs shown</dt>
                  <dd className="text-zinc-300">
                    {result.pairCount}
                    {result.cappedPairs ? ` (capped at ${result.maxPairs})` : ""}
                  </dd>
                </div>
              </dl>

              {result.pairCount === 0 ? (
                <p className="mt-4 rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 text-sm text-zinc-400">
                  No pairs met the threshold.
                  {result.maxOverlapPercent != null ? (
                    <>
                      {" "}
                      Highest overlap in this export was about{" "}
                      <strong className="text-zinc-300">{result.maxOverlapPercent}%</strong> —
                      try lowering the minimum.
                    </>
                  ) : null}
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto rounded-xl border border-zinc-800/90">
                  <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-zinc-800 text-xs uppercase tracking-wide text-zinc-500">
                        <th className="px-3 py-2 font-medium">Overlap</th>
                        <th className="px-3 py-2 font-medium">Writer A</th>
                        <th className="px-3 py-2 font-medium">Writer B</th>
                        <th className="px-3 py-2 font-medium">Preview A</th>
                        <th className="px-3 py-2 font-medium">Preview B</th>
                      </tr>
                    </thead>
                    <tbody className="text-zinc-300">
                      {result.pairs.map((p) => (
                        <tr key={`${p.assessmentIdA}-${p.assessmentIdB}`} className="border-b border-zinc-800/50 align-top last:border-0">
                          <td className="whitespace-nowrap px-3 py-2 font-mono text-amber-200/90">
                            {p.jaccardPercent}%
                          </td>
                          <td className="max-w-[200px] px-3 py-2 text-xs">
                            <div className="font-medium text-zinc-200">{p.writerLabelA}</div>
                            <div className="mt-0.5 font-mono text-[10px] text-zinc-600">
                              {p.assessmentIdA}
                            </div>
                          </td>
                          <td className="max-w-[200px] px-3 py-2 text-xs">
                            <div className="font-medium text-zinc-200">{p.writerLabelB}</div>
                            <div className="mt-0.5 font-mono text-[10px] text-zinc-600">
                              {p.assessmentIdB}
                            </div>
                          </td>
                          <td className="max-w-md px-3 py-2 text-xs leading-relaxed text-zinc-400">
                            {p.previewA}
                          </td>
                          <td className="max-w-md px-3 py-2 text-xs leading-relaxed text-zinc-400">
                            {p.previewB}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
