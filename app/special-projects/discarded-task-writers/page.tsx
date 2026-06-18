import Link from "next/link";
import { notFound } from "next/navigation";
import { DiscardedTaskWritersPanel } from "@/components/discarded-task-writers-panel";
import {
  buildDiscardedTaskWritersReport,
  listDiscardedTaskWritersProjectAuthors,
} from "@/lib/discarded-task-writers-report";
import { normalizeDiscardedTaskWritersReport } from "@/lib/discarded-task-writers-types";
import { fetchPromptLibraryMeta } from "@/lib/prompt-library-page";
import {
  buildProjectFilterOptionsFromRows,
  parseProjectFilter,
  projectFilterInList,
  type ProjectFilter,
} from "@/lib/task-project";
import { buildDiscardedWritersDisplayNamesForProject } from "@/lib/discarded-writers-display-names";
import { resolveFleetCookieForRequest } from "@/lib/fleet-session-api";
import { prisma } from "@/lib/prisma";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Discarded task writers",
};

function resolveProjectFilter(
  raw: Record<string, string | string[] | undefined>,
  options: ProjectFilter[],
): ProjectFilter {
  const parsed = parseProjectFilter(raw);
  if (parsed !== "all" && projectFilterInList(options, parsed)) {
    return parsed;
  }
  const firstProject = options.find((option) => option !== "all");
  return firstProject ?? "all";
}

export default async function DiscardedTaskWritersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const promptMeta = await fetchPromptLibraryMeta(prisma);
  const projectOptions = buildProjectFilterOptionsFromRows(promptMeta);
  const projectFilter = resolveProjectFilter(sp, projectOptions);

  if (projectFilter === "all") {
    notFound();
  }

  let fleetCookie: string | null = null;
  try {
    fleetCookie = await resolveFleetCookieForRequest();
  } catch {
    fleetCookie = null;
  }

  const nameByUserId = await buildDiscardedWritersDisplayNamesForProject(
    prisma,
    projectFilter,
    { cookie: fleetCookie },
  );

  const [rawReport, projectAuthors] = await Promise.all([
    buildDiscardedTaskWritersReport(prisma, {
      projectFilter,
      nameByUserId,
      cookie: fleetCookie,
    }),
    listDiscardedTaskWritersProjectAuthors(prisma, projectFilter, nameByUserId),
  ]);
  const report = normalizeDiscardedTaskWritersReport(rawReport);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-10 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          <Link
            href="/special-projects"
            className="text-zinc-500 transition hover:text-amber-200/90"
          >
            Special projects
          </Link>
          <span className="mx-2 text-zinc-700">/</span>
          <span>Discarded task writers</span>
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Discarded task writers
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Find task writers with multiple recently discarded tasks, or with high-revision tasks, in a
          project across all evaluation environments.
        </p>
      </header>

      <DiscardedTaskWritersPanel
        report={report}
        projectOptions={projectOptions}
        selectedProject={projectFilter}
        projectAuthors={projectAuthors}
      />
    </div>
  );
}
