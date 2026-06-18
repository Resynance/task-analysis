import { FeedbackDashboard, type FeedbackRow } from "@/components/feedback-dashboard";
import {
  buildFeedbackLibraryPage,
  fetchFeedbackLibraryMeta,
  parseFeedbackPromptQualityFilter,
  parseFeedbackSortParams,
  parseFeedbackUserFilter,
  parseFeedbackViewEnvFilter,
} from "@/lib/feedback-library-page";
import { parseFeedbackQaOutcomeFilter } from "@/lib/feedback-qa-outcome";
import { parseFeedbackWriterHelpfulFilter } from "@/lib/feedback-writer-helpful";
import { filterGuidelinesForUi } from "@/lib/guideline-scope";
import { parseLibraryPaginationParams } from "@/lib/library-pagination";
import { prisma } from "@/lib/prisma";
import {
  buildEnvFilterOptionsFromRows,
  envFilterInList,
  parseEnvFilter,
} from "@/lib/task-environment";
import {
  buildProjectFilterOptionsFromRows,
  parseProjectFilter,
  projectFilterInList,
  type ProjectFilter,
} from "@/lib/task-project";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function FeedbackPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const bodySearchQuery =
    typeof sp.q === "string"
      ? sp.q.trim()
      : Array.isArray(sp.q) && typeof sp.q[0] === "string"
        ? sp.q[0].trim()
        : "";
  const userSearchQuery = parseFeedbackUserFilter(sp);
  const viewEnvFilter = parseFeedbackViewEnvFilter(sp);
  const promptQualityFilter = parseFeedbackPromptQualityFilter(sp);
  const qaOutcomeFilter = parseFeedbackQaOutcomeFilter(sp);
  const writerHelpfulFilter = parseFeedbackWriterHelpfulFilter(sp);
  const { sort, order } = parseFeedbackSortParams(sp);
  const { page, perPage } = parseLibraryPaginationParams(sp);

  const [guidelineRows, meta] = await Promise.all([
    prisma.guideline.findMany({
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true },
    }),
    fetchFeedbackLibraryMeta(prisma),
  ]);

  const metaRows = meta.map((r) => ({
    projectKey: r.projectKey,
    envKey: r.envKey,
  }));

  const projectFilterOptions = buildProjectFilterOptionsFromRows(metaRows);
  const requestedProject = parseProjectFilter(sp);
  if (
    requestedProject !== "all" &&
    !projectFilterInList(projectFilterOptions, requestedProject)
  ) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (k === "project") continue;
      if (typeof v === "string") p.set(k, v);
      else if (Array.isArray(v)) {
        for (const s of v) if (typeof s === "string") p.append(k, s);
      }
    }
    const qs = p.toString();
    redirect(qs ? `/feedback?${qs}` : "/feedback");
  }
  const projectFilter: ProjectFilter = requestedProject;

  const envFilterOptions = buildEnvFilterOptionsFromRows(metaRows, projectFilter);
  const envFilter = parseEnvFilter(sp);
  if (envFilter !== "all" && !envFilterInList(envFilterOptions, envFilter)) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (k === "env") continue;
      if (typeof v === "string") p.set(k, v);
      else if (Array.isArray(v)) {
        for (const s of v) if (typeof s === "string") p.append(k, s);
      }
    }
    const qs = p.toString();
    redirect(qs ? `/feedback?${qs}` : "/feedback");
  }

  const guidelines = filterGuidelinesForUi(guidelineRows);
  const guidelineParam = typeof sp.guideline === "string" ? sp.guideline : "";
  const selectedGuidelineId =
    guidelines.find((g) => g.id === guidelineParam)?.id ?? guidelines[0]?.id ?? null;

  const library = await buildFeedbackLibraryPage({
    prisma,
    meta,
    projectFilter,
    envFilter,
    bodySearchQuery,
    userSearchQuery,
    viewEnvFilter,
    promptQualityFilter,
    qaOutcomeFilter,
    writerHelpfulFilter,
    sort,
    order,
    page,
    perPage,
  });

  const feedbackRows: FeedbackRow[] = library.rows;

  return (
    <FeedbackDashboard
      rows={feedbackRows}
      guidelines={guidelines}
      projectFilter={projectFilter}
      projectFilterOptions={library.projectFilterOptions}
      envFilter={envFilter}
      envFilterOptions={library.envFilterOptions}
      bodySearchQuery={bodySearchQuery}
      userSearchQuery={userSearchQuery}
      viewEnvFilter={viewEnvFilter}
      viewEnvOptions={library.viewEnvOptions}
      promptQualityFilter={promptQualityFilter}
      qaOutcomeFilter={qaOutcomeFilter}
      writerHelpfulFilter={writerHelpfulFilter}
      sortField={sort}
      sortDirection={order}
      selectedGuidelineId={selectedGuidelineId}
      page={library.page}
      perPage={library.perPage}
      totalFiltered={library.totalFiltered}
      totalPages={library.totalPages}
      pendingInScope={library.pendingInScope}
      userOptions={library.userOptions}
    />
  );
}
