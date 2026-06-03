import Link from "next/link";
import { PromptSimilarityCheckResults } from "@/components/prompt-similarity-check-results";
import { PromptSimilarityPdfExport } from "@/components/prompt-similarity-pdf-export";
import { prisma } from "@/lib/prisma";
import {
  formatSimilarityScopeLabel,
  getEnvFilterShortLabel,
  getProjectFilterShortLabel,
  loadPromptSimilarityCheckPage,
} from "@/lib/prompt-similarity-check";
import { getSpecialProjectUiLabels } from "@/lib/special-project-labels";
import {
  serializeEnvQueryValue,
  type EnvFilter,
} from "@/lib/task-environment";
import {
  serializeProjectQueryValue,
  type ProjectFilter,
} from "@/lib/task-project";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

export const dynamic = "force-dynamic";

const FILTER_CARD_CLASS =
  "rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-3";
const FILTER_LABEL_CLASS =
  "text-xs font-medium uppercase tracking-[0.16em] text-zinc-500";
const FILTER_SELECT_CLASS =
  "rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-200";

function envOptionValue(filter: EnvFilter): string {
  return serializeEnvQueryValue(filter);
}

function projectOptionValue(filter: ProjectFilter): string {
  return serializeProjectQueryValue(filter);
}

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SimilarityCheckPage({ searchParams }: PageProps) {
  const spLabels = getSpecialProjectUiLabels();
  const params = await searchParams;
  const userProfiles = loadUserLookupProfiles();
  const page = await loadPromptSimilarityCheckPage(prisma, params, userProfiles);
  const result = page.result;
  const scopeLabel = formatSimilarityScopeLabel(page.requestedScope);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          {spLabels.projectsEyebrowLabel} / Similarity check
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Prompt similarity check
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Find near-duplicate prompt bodies in a selected project and environment using
          word-shingle Jaccard overlap. Compare across all authors in the environment,
          within each author&apos;s tasks, or target a specific user to compare their tasks
          against the rest of the dataset.
        </p>
        <p className="mt-3 text-sm">
          <Link
            href="/special-projects"
            className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
          >
            {spLabels.projectsHubBackLabel}
          </Link>
        </p>
      </header>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5">
        <h2 className="text-lg font-semibold text-zinc-100">Scope</h2>
        <p className="mt-2 text-sm text-zinc-400">
          Choose a project and environment, then run the check. When a target user is
          selected, project and environment are optional — leave them blank to compare
          against the entire dataset. Only tasks with{" "}
          <code className="text-zinc-400">task_lifecycle_status</code> = production are
          included. Minimum overlap defaults to 25%.
        </p>

        <form method="get" className="mt-6 grid gap-4 md:grid-cols-2">
          <div className={FILTER_CARD_CLASS}>
            <label className={FILTER_LABEL_CLASS} htmlFor="project">
              Project
            </label>
            <select
              id="project"
              name="project"
              className={`mt-2 w-full ${FILTER_SELECT_CLASS}`}
              defaultValue={
                page.requestedProject === "all"
                  ? ""
                  : projectOptionValue(page.requestedProject)
              }
            >
              <option value="">
                {page.targetUserId ? "All projects" : "Select project…"}
              </option>
              {page.projectFilterOptions.map((opt) => (
                <option key={projectOptionValue(opt)} value={projectOptionValue(opt)}>
                  {getProjectFilterShortLabel(opt)}
                </option>
              ))}
            </select>
          </div>

          <div className={FILTER_CARD_CLASS}>
            <label className={FILTER_LABEL_CLASS} htmlFor="env">
              Environment
            </label>
            <select
              id="env"
              name="env"
              className={`mt-2 w-full ${FILTER_SELECT_CLASS}`}
              defaultValue={
                page.requestedEnv === "all"
                  ? ""
                  : envOptionValue(page.requestedEnv)
              }
            >
              <option value="">
                {page.targetUserId ? "All environments" : "Select environment…"}
              </option>
              {page.envFilterOptions.map((opt) => (
                <option key={envOptionValue(opt)} value={envOptionValue(opt)}>
                  {getEnvFilterShortLabel(opt)}
                </option>
              ))}
            </select>
          </div>

          <div className={FILTER_CARD_CLASS}>
            <label className={FILTER_LABEL_CLASS} htmlFor="scope">
              Comparison mode
            </label>
            <select
              id="scope"
              name="scope"
              className={`mt-2 w-full ${FILTER_SELECT_CLASS}`}
              defaultValue={page.requestedScope}
            >
              <option value="environment">Environment (all authors)</option>
              <option value="user">Per author (within each writer)</option>
            </select>
          </div>

          <div className={FILTER_CARD_CLASS}>
            <label className={FILTER_LABEL_CLASS} htmlFor="min">
              Minimum overlap (%)
            </label>
            <input
              id="min"
              name="min"
              type="number"
              min={10}
              max={95}
              step={5}
              className={`mt-2 w-full ${FILTER_SELECT_CLASS}`}
              defaultValue={page.requestedMinPercent}
            />
          </div>

          <div className={FILTER_CARD_CLASS}>
            <label className={FILTER_LABEL_CLASS} htmlFor="targetUser">
              Target user <span className="text-zinc-600">(optional)</span>
            </label>
            <select
              id="targetUser"
              name="targetUser"
              className={`mt-2 w-full ${FILTER_SELECT_CLASS}`}
              defaultValue={page.targetUserId ?? ""}
            >
              <option value="">All users (no filter)</option>
              {page.authorOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} ({opt.taskCount})
                </option>
              ))}
            </select>
          </div>

          <div className={`${FILTER_CARD_CLASS} flex items-center gap-3`}>
            <input
              id="includeTryouts"
              name="includeTryouts"
              type="checkbox"
              value="1"
              defaultChecked={page.includeTryouts}
              className="size-4 rounded border-zinc-700 bg-zinc-950 text-amber-600"
            />
            <label htmlFor="includeTryouts" className="text-sm text-zinc-300">
              Include tryouts onboarding imports
            </label>
          </div>

          <div className="flex flex-wrap items-end gap-3 md:col-span-2">
            <button
              type="submit"
              className="rounded-lg border border-amber-800/80 bg-amber-950/50 px-5 py-2.5 text-sm font-medium text-amber-100 transition hover:border-amber-600 hover:bg-amber-950/80"
            >
              Run similarity check
            </button>
            {page.requestedProject !== "all" ? (
              <PromptSimilarityPdfExport
                project={page.requestedProject}
                scope={page.requestedScope}
                minPercent={page.requestedMinPercent}
                includeTryouts={page.includeTryouts}
              />
            ) : null}
          </div>
        </form>

        {page.runBlockedReason && !result ? (
          <p className="mt-4 text-sm text-zinc-500">{page.runBlockedReason}</p>
        ) : null}

        {page.libraryTotal === 0 ? (
          <p className="mt-4 text-sm text-amber-300/90">
            No prompts in the database yet. Add JSON/CSV under{" "}
            <code className="text-zinc-400">prompts/</code> and run{" "}
            <code className="text-zinc-400">npm run db:import</code>.
          </p>
        ) : page.projectFilterOptions.length === 0 ? (
          <p className="mt-4 text-sm text-amber-300/90">
            {page.libraryTotal} prompts exist but none have a project slug — check import paths
            under <code className="text-zinc-400">prompts/</code>.
          </p>
        ) : null}
      </section>

      {result ? (
        <PromptSimilarityCheckResults
          result={result}
          scopeLabel={scopeLabel}
          includeTryouts={page.includeTryouts}
        />
      ) : null}
    </div>
  );
}
