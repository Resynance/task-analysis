import Link from "next/link";
import { AiDetectionPanel } from "@/components/ai-detection-panel";
import { AI_DETECTION_WINDOW_DAYS, loadAiDetectionPage } from "@/lib/ai-detection";
import { prisma } from "@/lib/prisma";
import { loadSeniorReviewFlagsOffboardingPresence } from "@/lib/senior-review-flags-offboarding-presence";
import { getSpecialProjectUiLabels } from "@/lib/special-project-labels";
import {
  getEnvFilterShortLabel,
  serializeEnvQueryValue,
  type EnvFilter,
} from "@/lib/task-environment";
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

function envOptionValue(filter: EnvFilter): string {
  return serializeEnvQueryValue(filter);
}

function projectOptionValue(filter: ProjectFilter): string {
  return serializeProjectQueryValue(filter);
}

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AiDetectionPage({ searchParams }: PageProps) {
  const spLabels = getSpecialProjectUiLabels();
  const params = await searchParams;
  const [page, offboardingPresence] = await Promise.all([
    loadAiDetectionPage(prisma, params, loadUserLookupProfiles()),
    loadSeniorReviewFlagsOffboardingPresence(prisma),
  ]);

  const projectQuery =
    page.requestedProject === "all" ? "" : projectOptionValue(page.requestedProject);
  const envQuery =
    page.requestedEnv === "all" ? "all" : envOptionValue(page.requestedEnv);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          {spLabels.projectsEyebrowLabel} / AI detection
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          AI detection
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Examine production tasks from the past {AI_DETECTION_WINDOW_DAYS} days in a selected
          project and environment. Run LLM review to flag prompts that may have been AI-generated
          before submission.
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
          Select a project and optionally narrow to one environment. Only tasks with{" "}
          <code className="text-zinc-400">task_lifecycle_status = production</code> created in the
          rolling {AI_DETECTION_WINDOW_DAYS}-day window are included. Tryouts projects are
          excluded.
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
            <label className={FILTER_LABEL_CLASS} htmlFor="env">
              Environment
            </label>
            <select
              id="env"
              name="env"
              className={`mt-2 w-full ${FILTER_SELECT_CLASS}`}
              defaultValue={envQuery}
            >
              <option value="all">All environments</option>
              {page.envFilterOptions
                .filter((opt) => opt !== "all")
                .map((opt) => (
                  <option key={envOptionValue(opt)} value={envOptionValue(opt)}>
                    {getEnvFilterShortLabel(opt)}
                  </option>
                ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              className="rounded-full border border-amber-800/60 bg-amber-950/30 px-5 py-2.5 text-sm font-medium text-amber-200/90 transition hover:border-amber-600/70 hover:bg-amber-900/40"
            >
              Load tasks
            </button>
          </div>
        </form>
      </section>

      {!page.scopeReady ? (
        <p className="text-sm text-zinc-500">{page.runBlockedReason}</p>
      ) : page.report ? (
        <AiDetectionPanel
          initialReport={page.report}
          project={projectQuery}
          env={envQuery}
          offboardingPresence={offboardingPresence.task_writers}
        />
      ) : null}
    </div>
  );
}
