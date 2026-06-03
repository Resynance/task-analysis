import Link from "next/link";
import { loadGradedAssessmentsExport } from "@/lib/fleet-graded-assessments";
import { getGradedAssessmentsJsonRelative } from "@/lib/repo-paths";
import { getSpecialProjectUiLabels } from "@/lib/special-project-labels";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const BASE_PATH = "/special-projects/graded-assessments";

function parsePage(raw: string | string[] | undefined): number {
  const s = Array.isArray(raw) ? raw[0] : raw;
  const n = Number.parseInt(s ?? "1", 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return n;
}

function formatScoreParts(
  num: number | null | undefined,
  den: number | null | undefined,
): string | null {
  if (num == null || den == null || den === 0) return null;
  const pct = Math.round((100 * num) / den);
  return `${num} / ${den} (${pct}%)`;
}

function pageHref(page: number): string {
  return page <= 1 ? BASE_PATH : `${BASE_PATH}?page=${page}`;
}

export default async function GradedAssessmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const spLabels = getSpecialProjectUiLabels();
  const data = loadGradedAssessmentsExport();
  const rel = getGradedAssessmentsJsonRelative();

  const pageParsed = parsePage(sp.page);
  const total = data?.assessments.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageSafe = Math.min(Math.max(1, pageParsed), totalPages);
  const start = (pageSafe - 1) * PAGE_SIZE;
  const slice = data?.assessments.slice(start, start + PAGE_SIZE) ?? [];
  const from = total === 0 ? 0 : start + 1;
  const to = Math.min(start + PAGE_SIZE, total);

  const prevHref = pageSafe > 1 ? pageHref(pageSafe - 1) : null;
  const nextHref = pageSafe < totalPages ? pageHref(pageSafe + 1) : null;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          {spLabels.projectsEyebrowLabel} / Graded assessments
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Fleet graded assessments
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Local snapshot from <code className="text-zinc-500">{rel}</code>. Refresh with{" "}
          <code className="text-zinc-500">npm run fleet:graded-assessments</code> (or{" "}
          <code className="text-zinc-500">npm run fleet:ingest-grade-har</code> from a HAR).
        </p>
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <Link
            href="/special-projects/graded-assessments/similarity"
            className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
          >
            Submitted prompt similarity (on demand)
          </Link>
          <span className="text-zinc-600">·</span>
          <Link
            href="/special-projects"
            className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
          >
            {spLabels.projectsHubBackLabel}
          </Link>
        </p>
      </header>

      {!data ? (
        <section className="rounded-2xl border border-amber-800/50 bg-amber-950/20 p-5 text-sm text-amber-100/90">
          <p className="font-medium">No export found</p>
          <p className="mt-2 text-amber-100/80">
            Run (from repo root, after setting <code className="text-amber-200/90">FLEETAI_COOKIE</code>):
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-amber-900/50 bg-zinc-950 p-3 text-xs text-zinc-300">
            npm run fleet:graded-assessments
          </pre>
        </section>
      ) : (
        <>
          <p className="text-sm text-zinc-500">
            {data.rowCount} row{data.rowCount === 1 ? "" : "s"} · exported {data.exportedAt}
            {total > 0 ? (
              <>
                {" "}
                · Showing {from}–{to} of {total} · Page {pageSafe} of {totalPages}
              </>
            ) : null}
            {" "}
            ·{" "}
            <a
              href="/api/special-projects/graded-assessments/export"
              className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
            >
              Download CSV (full export)
            </a>
          </p>

          <div className="flex flex-col gap-4">
            {slice.map((row) => (
              <article
                key={row.assessmentId}
                className="rounded-2xl border border-zinc-800 bg-zinc-950/50 px-4 py-4 sm:px-5 sm:py-5"
              >
                <p className="text-xs uppercase tracking-wider text-zinc-600">Submitted prompt</p>
                <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-zinc-800/80 bg-zinc-950/80 p-3 font-sans text-sm leading-relaxed text-zinc-300">
                  {row.submittedPrompt?.trim() ? row.submittedPrompt : "—"}
                </pre>
                <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs uppercase tracking-wider text-zinc-600">Assessment id</dt>
                    <dd className="mt-1 font-[family-name:var(--font-mono)] text-sm text-zinc-300">
                      {row.assessmentId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wider text-zinc-600">Total score</dt>
                    <dd className="mt-1 font-[family-name:var(--font-mono)] text-lg text-amber-200/90">
                      {formatScoreParts(row.scoreNumerator, row.scoreDenominator) ?? "—"}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>

          {total > 0 ? (
            <nav className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800/80 pt-6 text-sm text-zinc-400">
              <span>
                Page {pageSafe} of {totalPages}
              </span>
              <div className="flex gap-3">
                {prevHref ? (
                  <Link
                    href={prevHref}
                    className="rounded-full border border-zinc-700/80 px-4 py-1.5 text-zinc-200 transition hover:border-amber-700/50 hover:text-amber-100/90"
                  >
                    Previous
                  </Link>
                ) : (
                  <span className="cursor-not-allowed rounded-full border border-zinc-800/50 px-4 py-1.5 text-zinc-600">
                    Previous
                  </span>
                )}
                {nextHref ? (
                  <Link
                    href={nextHref}
                    className="rounded-full border border-zinc-700/80 px-4 py-1.5 text-zinc-200 transition hover:border-amber-700/50 hover:text-amber-100/90"
                  >
                    Next
                  </Link>
                ) : (
                  <span className="cursor-not-allowed rounded-full border border-zinc-800/50 px-4 py-1.5 text-zinc-600">
                    Next
                  </span>
                )}
              </div>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
