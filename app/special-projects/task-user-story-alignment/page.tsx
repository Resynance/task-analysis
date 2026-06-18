import Link from "next/link";
import { TaskUserStoryAlignmentPanel } from "@/components/task-user-story-alignment-panel";
import { prisma } from "@/lib/prisma";
import { getSpecialProjectUiLabels } from "@/lib/special-project-labels";
import { loadTaskUserStoryAlignmentPage } from "@/lib/task-user-story-alignment";
import {
  getProjectFilterShortLabel,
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

function projectOptionValue(filter: ProjectFilter): string {
  return serializeProjectQueryValue(filter);
}

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function TaskUserStoryAlignmentPage({ searchParams }: PageProps) {
  const spLabels = getSpecialProjectUiLabels();
  const params = await searchParams;
  const page = await loadTaskUserStoryAlignmentPage(
    prisma,
    params,
    loadUserLookupProfiles(),
  );

  const minCoverage =
    typeof params.minCoverage === "string"
      ? Number.parseInt(params.minCoverage, 10)
      : 20;
  const projectQuery =
    page.requestedProject === "all" ? "" : projectOptionValue(page.requestedProject);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          {spLabels.projectsEyebrowLabel} / Task vs user story
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Task vs user story alignment
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Compare production task prompts against their user-story scenario text. Heuristic
          keyword coverage flags likely mismatches; LLM review judges whether the prompt fits the
          story&apos;s product context, persona, and goals.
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
          Select a project to compare production tasks across all environments. Only tasks with{" "}
          <code className="text-zinc-400">task_lifecycle_status = production</code> are included
          (draft, discarded, and unset statuses are excluded). Results are broken down by
          environment. User stories resolve from{" "}
          <code className="text-zinc-400">extra.user_story</code> or{" "}
          <code className="text-zinc-400">scenarios/&lt;env&gt;.json</code>.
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
              defaultValue={projectQuery}
              required
            >
              <option value="">Select project…</option>
              {page.projectFilterOptions.map((opt) => (
                <option key={projectOptionValue(opt)} value={projectOptionValue(opt)}>
                  {getProjectFilterShortLabel(opt)}
                </option>
              ))}
            </select>
          </div>

          <div className={FILTER_CARD_CLASS}>
            <label className={FILTER_LABEL_CLASS} htmlFor="minCoverage">
              Min keyword coverage %
            </label>
            <input
              id="minCoverage"
              name="minCoverage"
              type="number"
              min={5}
              max={80}
              defaultValue={Number.isFinite(minCoverage) ? minCoverage : 20}
              className={`mt-2 w-full ${FILTER_SELECT_CLASS}`}
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              className="rounded-full border border-amber-800/60 bg-amber-950/30 px-5 py-2.5 text-sm font-medium text-amber-200/90 transition hover:border-amber-600/70 hover:bg-amber-900/40"
            >
              Load alignment report
            </button>
          </div>
        </form>
      </section>

      {!page.scopeReady ? (
        <p className="text-sm text-zinc-500">
          Choose a project to load tasks and compare them against user stories.
        </p>
      ) : page.report ? (
        <TaskUserStoryAlignmentPanel
          initialReport={page.report}
          project={projectQuery}
          minCoverage={page.report.minKeywordCoveragePercent}
        />
      ) : null}
    </div>
  );
}
