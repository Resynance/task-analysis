import Link from "next/link";
import { PromptSimilarityPdfExport } from "@/components/prompt-similarity-pdf-export";
import type { PromptSimilarityCheckResult } from "@/lib/prompt-similarity-check";
import {
  getEnvFilterShortLabel,
  getProjectFilterShortLabel,
  PROMPT_SIMILARITY_SOFT_CAP,
} from "@/lib/prompt-similarity-check";
import { isValidAuthorDisplayName } from "@/lib/author-display";
import { encodeUserKeyForPath } from "@/lib/users-directory-keys";
import { getEnvironmentLabel } from "@/lib/task-environment";

type Props = {
  result: PromptSimilarityCheckResult;
  scopeLabel: string;
  includeTryouts?: boolean;
};

export function PromptSimilarityCheckResults({
  result,
  scopeLabel,
  includeTryouts = false,
}: Props) {
  return (
    <section className="flex flex-col gap-6">
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-zinc-100">Summary</h2>
          <PromptSimilarityPdfExport
            project={result.projectFilter}
            scope={result.scope}
            minPercent={result.minJaccardPercent}
            includeTryouts={includeTryouts}
          />
        </div>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-zinc-500">Project</dt>
            <dd className="text-zinc-200">
              {getProjectFilterShortLabel(result.projectFilter)}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500">Environment</dt>
            <dd className="text-zinc-200">
              {getEnvFilterShortLabel(result.envFilter)}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500">Mode</dt>
            <dd className="text-zinc-200">{scopeLabel}</dd>
          </div>
          {result.targetUserId ? (
            <>
              <div>
                <dt className="text-zinc-500">Target user</dt>
                <dd className="text-amber-200/90 font-medium">
                  {result.targetUserLabel ?? result.targetUserId}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">User tasks</dt>
                <dd className="text-zinc-200">{result.targetUserTaskCount}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Dataset tasks (other authors)</dt>
                <dd className="text-zinc-200">{result.datasetTaskCount}</dd>
              </div>
            </>
          ) : null}
          <div>
            <dt className="text-zinc-500">Production (lifecycle)</dt>
            <dd className="text-zinc-200">
              {result.scopeDiagnostics.matchProductionCount}
              {result.scopeDiagnostics.nonProductionExcludedCount > 0
                ? ` (${result.scopeDiagnostics.nonProductionExcludedCount} non-production excluded)`
                : ""}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500">Compared after filters</dt>
            <dd className="text-zinc-200">{result.promptCount}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">Comparable prompts</dt>
            <dd className="text-zinc-200">{result.comparablePromptCount}</dd>
          </div>
          {result.emptyTextCount > 0 ? (
            <div>
              <dt className="text-zinc-500">Missing prompt text</dt>
              <dd className="text-amber-300/90">{result.emptyTextCount}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-zinc-500">Pairs at or above threshold</dt>
            <dd className="text-zinc-200">
              {result.pairCount} (min {result.minJaccardPercent}%)
            </dd>
          </div>
        </dl>
        {result.promptCount > PROMPT_SIMILARITY_SOFT_CAP ? (
          <p className="mt-3 text-sm text-amber-300/90">
            Large scope ({result.promptCount} prompts). Results show up to the
            highest-overlap pairs only.
          </p>
        ) : null}
        {result.cappedPairs ? (
          <p className="mt-2 text-sm text-amber-300/90">
            Pair list truncated to the top overlaps.
          </p>
        ) : null}
        {result.pairCount === 0 ? (
          <div className="mt-3 space-y-2">
            <p className="text-sm text-zinc-400">
              No pairs met the {result.minJaccardPercent}% overlap threshold.
            </p>
            {result.promptCount < 2 ? (
              <ScopeEmptyHint result={result} />
            ) : result.emptyTextCount > 0 &&
              result.emptyTextCount >= result.promptCount - 1 ? (
              <p className="text-sm text-amber-300/90">
                {result.emptyTextCount} of {result.promptCount} prompts have no prompt text
                in the database (empty <code className="text-zinc-400">body</code> and no
                fallback in metadata). Re-import from{" "}
                <code className="text-zinc-400">prompts/</code> with{" "}
                <code className="text-zinc-400">npm run db:import</code> so prompt bodies are
                stored.
              </p>
            ) : result.comparablePromptCount < 2 ? (
              <p className="text-sm text-amber-300/90">
                {result.promptCount} prompts in scope but only {result.comparablePromptCount}{" "}
                had enough text after normalization. Lower the overlap threshold or check for
                very short / non-Latin prompt bodies.
              </p>
            ) : result.maxOverlapPercent != null ? (
              <p className="text-sm text-amber-300/90">
                Highest overlap in this scope was {result.maxOverlapPercent}% — try
                lowering the minimum overlap, or switch to{" "}
                <strong className="font-medium text-amber-200/90">
                  Environment (all authors)
                </strong>{" "}
                if duplicates are from different writers.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {result.scope === "user" && result.authorSummaries.length > 0 ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5">
          <h3 className="text-base font-semibold text-zinc-100">
            Authors with overlaps
          </h3>
          <ul className="mt-3 flex flex-wrap gap-2 text-xs text-zinc-300">
            {result.authorSummaries.map((row) => (
              <li
                key={row.authorKey}
                className="rounded-full border border-zinc-800 bg-zinc-900/70 px-3 py-1"
              >
                {row.authorLabel} · {row.pairCount} pair
                {row.pairCount === 1 ? "" : "s"} · {row.promptCount} prompts
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {result.pairs.length > 0 ? (
        <div className="overflow-x-auto rounded-2xl border border-zinc-800">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-zinc-800 bg-zinc-950/90 text-xs uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3">Overlap</th>
                <th className="px-4 py-3">Task A</th>
                <th className="px-4 py-3">Task B</th>
                  {result.scope === "environment" ? (
                    <th className="px-4 py-3">Authors (email)</th>
                  ) : null}
                <th className="px-4 py-3">Preview A</th>
                <th className="px-4 py-3">Preview B</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {result.pairs.map((pair) => (
                <tr key={`${pair.promptAId}-${pair.promptBId}`} className="align-top">
                  <td className="whitespace-nowrap px-4 py-3 font-[family-name:var(--font-mono)] text-amber-200/90">
                    {pair.jaccardPercent}%
                  </td>
                  <td className="px-4 py-3 text-zinc-300">
                    <div className="font-[family-name:var(--font-mono)] text-xs text-zinc-500">
                      {pair.sourceKeyA ?? pair.promptAId}
                    </div>
                    <Link
                      href={`/?prompt=${encodeURIComponent(pair.promptAId)}`}
                      className="text-amber-200/80 hover:underline"
                    >
                      Open
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-zinc-300">
                    <div className="font-[family-name:var(--font-mono)] text-xs text-zinc-500">
                      {pair.sourceKeyB ?? pair.promptBId}
                    </div>
                    <Link
                      href={`/?prompt=${encodeURIComponent(pair.promptBId)}`}
                      className="text-amber-200/80 hover:underline"
                    >
                      Open
                    </Link>
                  </td>
                  {result.scope === "environment" ? (
                    <td className="px-4 py-3 text-xs text-zinc-400">
                      {pair.authorKeyA === pair.authorKeyB ? (
                        <AuthorContactCell
                          side="A & B"
                          authorKey={pair.authorKeyA}
                          email={pair.authorEmailA}
                          name={pair.authorNameA}
                        />
                      ) : (
                        <div className="space-y-2">
                          <AuthorContactCell
                            side="A"
                            authorKey={pair.authorKeyA}
                            email={pair.authorEmailA}
                            name={pair.authorNameA}
                          />
                          <AuthorContactCell
                            side="B"
                            authorKey={pair.authorKeyB}
                            email={pair.authorEmailB}
                            name={pair.authorNameB}
                          />
                        </div>
                      )}
                    </td>
                  ) : null}
                  <td className="max-w-xs px-4 py-3 text-xs text-zinc-500">
                    {pair.previewA}
                  </td>
                  <td className="max-w-xs px-4 py-3 text-xs text-zinc-500">
                    {pair.previewB}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

function AuthorContactCell({
  side,
  authorKey,
  email,
  name,
}: {
  side: string;
  authorKey: string;
  email: string | null;
  name: string | null;
}) {
  const profileHref =
    authorKey !== "unknown" ? `/users/${encodeUserKeyForPath(authorKey)}` : null;
  const showName =
    isValidAuthorDisplayName(name) &&
    (!email || name!.toLowerCase() !== email.toLowerCase());

  const contact = email ? (
    profileHref ? (
      <Link href={profileHref} className="text-amber-200/90 hover:underline">
        {email}
      </Link>
    ) : (
      <a href={`mailto:${email}`} className="text-amber-200/90 hover:underline">
        {email}
      </a>
    )
  ) : showName ? (
    profileHref ? (
      <Link href={profileHref} className="text-zinc-300 hover:underline">
        {name}
      </Link>
    ) : (
      <span className="text-zinc-300">{name}</span>
    )
  ) : (
    <span className="text-zinc-500">Unknown author</span>
  );

  return (
    <div className="flex gap-2">
      <span className="shrink-0 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-wide text-zinc-600">
        {side}
      </span>
      <div className="min-w-0">
        {contact}
        {showName && email ? <p className="text-zinc-500">{name}</p> : null}
      </div>
    </div>
  );
}

function ScopeEmptyHint({
  result,
}: {
  result: import("@/lib/prompt-similarity-check").PromptSimilarityCheckResult;
}) {
  const d = result.scopeDiagnostics;

  if (d.libraryTotal === 0) {
    return (
      <p className="text-sm text-amber-300/90">
        No prompts in the database. Import task exports from{" "}
        <code className="text-zinc-400">prompts/</code> with{" "}
        <code className="text-zinc-400">npm run db:import</code>, then try again.
      </p>
    );
  }

  if (d.matchProjectEnvCount > 0 && d.matchProductionCount === 0) {
    return (
      <p className="text-sm text-amber-300/90">
        {d.matchProjectEnvCount} prompt
        {d.matchProjectEnvCount === 1 ? "" : "s"} match this project/environment, but none have{" "}
        <code className="text-zinc-400">task_lifecycle_status</code> = production (
        {d.nonProductionExcludedCount} excluded). Re-import tasks with lifecycle metadata or pick a
        different scope.
      </p>
    );
  }

  if (d.matchProjectEnvCount > 0 && result.promptCount === 0 && d.tryoutsExcludedCount > 0) {
    return (
      <p className="text-sm text-amber-300/90">
        {d.matchProjectEnvCount} prompt
        {d.matchProjectEnvCount === 1 ? "" : "s"} match this project/environment, but all were
        excluded as tryouts. Check{" "}
        <strong className="font-medium text-amber-200/90">
          Include tryouts onboarding imports
        </strong>{" "}
        and run again, or pick a production project (e.g. fos_code, pm).
      </p>
    );
  }

  if (d.matchProjectCount > 0 && d.matchProjectEnvCount === 0) {
    return (
      <div className="space-y-2 text-sm text-amber-300/90">
        <p>
          {d.matchProjectCount} prompt{d.matchProjectCount === 1 ? "" : "s"} in project{" "}
          <strong className="font-medium text-amber-200/90">
            {getProjectFilterShortLabel(result.projectFilter)}
          </strong>
          , but none for environment{" "}
          <strong className="font-medium text-amber-200/90">
            {getEnvFilterShortLabel(result.envFilter)}
          </strong>
          . Pick an environment from this project:
        </p>
        <ul className="list-inside list-disc text-zinc-400">
          {d.envCountsInProject.slice(0, 8).map((row) => (
            <li key={row.envKey}>
              {row.envKey === "(no env)"
                ? "No env key"
                : getEnvironmentLabel(row.envKey)}{" "}
              ({row.envKey}) — {row.count} prompt{row.count === 1 ? "" : "s"}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <p className="text-sm text-amber-300/90">
      Only {result.promptCount} prompt
      {result.promptCount === 1 ? "" : "s"} after production + tryouts filters (
      {d.matchProductionCount} production in scope). The library has {d.libraryTotal} prompts
      total — confirm <code className="text-zinc-400">npm run db:import</code> and filters.
    </p>
  );
}
