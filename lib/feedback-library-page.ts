import type { FeedbackRow } from "@/components/feedback-dashboard";
import type { PrismaClient } from "@/generated/prisma/client";
import type { PromptScore } from "@/generated/prisma/enums";
import { filterRowsByProject } from "@/lib/filter-prompts-by-project";
import {
  parseFeedbackPromptQualityRating,
  promptQualityRatingDisplayLabel,
  rawPromptQualityRating,
} from "@/lib/feedback-prompt-quality-rating";
import {
  getFeedbackQaOutcome,
  matchesFeedbackQaOutcomeFilter,
  parseExplicitIsPositive,
  type FeedbackQaOutcomeFilter,
} from "@/lib/feedback-qa-outcome";
import { getFeedbackRejectionReasonLabel } from "@/lib/feedback-rejection-reason";
import {
  getFeedbackWriterHelpful,
  matchesFeedbackWriterHelpfulFilter,
  type FeedbackWriterHelpfulFilter,
} from "@/lib/feedback-writer-helpful";
import {
  buildEnvFilterOptionsFromRows,
  envMatchesFilter,
  type EnvFilter,
} from "@/lib/task-environment";
import {
  buildProjectFilterOptionsFromRows,
  type ProjectFilter,
} from "@/lib/task-project";

export type FeedbackLibraryMetaRow = {
  id: string;
  projectKey: string;
  envKey: string | null;
  score: PromptScore | null;
  createdAt: Date;
  analyzedAt: Date | null;
  createdById: string | null;
  createdByName: string | null;
  createdByEmail: string | null;
  extra: unknown;
};

export type FeedbackSortField = "createdAt" | "score";
export type FeedbackSortOrder = "desc" | "asc";
export type FeedbackPromptQualityFilter =
  | "all"
  | "top_10"
  | "bottom_10"
  | "rated"
  | "unrated";

const BODY_SEARCH_CHUNK = 280;

export function feedbackAuthorLabel(row: {
  createdByName: string | null;
  createdByEmail: string | null;
  createdById: string | null;
}): string {
  return (
    row.createdByName?.trim() ||
    row.createdByEmail?.trim() ||
    row.createdById?.trim() ||
    "Unknown user"
  );
}

export function parseFeedbackUserFilter(
  sp: Record<string, string | string[] | undefined>,
): string {
  const raw = typeof sp.user === "string" ? sp.user.trim() : "";
  return raw;
}

export function parseFeedbackViewEnvFilter(
  sp: Record<string, string | string[] | undefined>,
): string {
  const raw = typeof sp.viewEnv === "string" ? sp.viewEnv.trim() : "";
  return raw && raw !== "all" ? raw : "all";
}

export function parseFeedbackPromptQualityFilter(
  sp: Record<string, string | string[] | undefined>,
): FeedbackPromptQualityFilter {
  const raw = typeof sp.rating === "string" ? sp.rating.trim() : "";
  if (
    raw === "top_10" ||
    raw === "bottom_10" ||
    raw === "rated" ||
    raw === "unrated"
  ) {
    return raw;
  }
  return "all";
}

export function parseFeedbackSortParams(
  sp: Record<string, string | string[] | undefined>,
): { sort: FeedbackSortField; order: FeedbackSortOrder } {
  const sortRaw = typeof sp.sort === "string" ? sp.sort.trim() : "";
  const orderRaw = typeof sp.order === "string" ? sp.order.trim() : "";
  const sort: FeedbackSortField = sortRaw === "score" ? "score" : "createdAt";
  const order: FeedbackSortOrder = orderRaw === "asc" ? "asc" : "desc";
  return { sort, order };
}

export async function fetchFeedbackLibraryMeta(
  prisma: PrismaClient,
): Promise<FeedbackLibraryMetaRow[]> {
  return prisma.feedback.findMany({
    select: {
      id: true,
      projectKey: true,
      envKey: true,
      score: true,
      createdAt: true,
      analyzedAt: true,
      createdById: true,
      createdByName: true,
      createdByEmail: true,
      extra: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

async function narrowFeedbackMetaByBodySearch(
  prisma: PrismaClient,
  meta: FeedbackLibraryMetaRow[],
  query: string,
): Promise<FeedbackLibraryMetaRow[]> {
  const q = query.trim().toLowerCase();
  if (!q) return meta;
  const ids = meta.map((row) => row.id);
  const matched = new Set<string>();
  for (let i = 0; i < ids.length; i += BODY_SEARCH_CHUNK) {
    const chunk = ids.slice(i, i + BODY_SEARCH_CHUNK);
    const rows = await prisma.feedback.findMany({
      where: { id: { in: chunk } },
      select: { id: true, body: true },
    });
    for (const row of rows) {
      if (row.body.toLowerCase().includes(q)) matched.add(row.id);
    }
  }
  return meta.filter((row) => matched.has(row.id));
}

function matchesPromptQualityFilter(
  extra: unknown,
  filter: FeedbackPromptQualityFilter,
): boolean {
  const raw = rawPromptQualityRating(extra);
  const rating = parseFeedbackPromptQualityRating(extra);
  if (filter === "all") return true;
  if (filter === "top_10") return rating === "top_10";
  if (filter === "bottom_10") return rating === "bottom_10";
  if (filter === "rated") return raw != null;
  return raw == null;
}

export function sortFeedbackMetaRows(
  rows: FeedbackLibraryMetaRow[],
  sort: FeedbackSortField,
  order: FeedbackSortOrder,
): FeedbackLibraryMetaRow[] {
  const scoreOrder: Record<PromptScore, number> = {
    EXCELLENT: 3,
    AVERAGE: 2,
    POOR: 1,
    PRUNED: 0,
  };

  return [...rows].sort((a, b) => {
    if (sort === "createdAt") {
      const aTime = a.createdAt.getTime();
      const bTime = b.createdAt.getTime();
      return order === "asc" ? aTime - bTime : bTime - aTime;
    }

    const aScore = a.score ? scoreOrder[a.score] : 0;
    const bScore = b.score ? scoreOrder[b.score] : 0;
    return order === "asc" ? aScore - bScore : bScore - aScore;
  });
}

export async function buildFeedbackLibraryPage(options: {
  prisma: PrismaClient;
  meta: FeedbackLibraryMetaRow[];
  projectFilter: ProjectFilter;
  envFilter: EnvFilter;
  bodySearchQuery: string;
  userSearchQuery: string;
  viewEnvFilter: string;
  promptQualityFilter: FeedbackPromptQualityFilter;
  qaOutcomeFilter: FeedbackQaOutcomeFilter;
  writerHelpfulFilter: FeedbackWriterHelpfulFilter;
  sort: FeedbackSortField;
  order: FeedbackSortOrder;
  page: number;
  perPage: number;
}): Promise<{
  rows: FeedbackRow[];
  projectFilterOptions: ProjectFilter[];
  envFilterOptions: EnvFilter[];
  viewEnvOptions: string[];
  userOptions: string[];
  totalFiltered: number;
  page: number;
  perPage: number;
  totalPages: number;
  pendingInScope: number;
}> {
  const {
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
  } = options;

  const projectFilterOptions = buildProjectFilterOptionsFromRows(meta);
  const envFilterOptions = buildEnvFilterOptionsFromRows(meta, projectFilter);

  let scoped = filterRowsByProject(meta, projectFilter);
  scoped = scoped.filter((row) => envMatchesFilter(row.envKey, envFilter));

  if (bodySearchQuery.trim()) {
    scoped = await narrowFeedbackMetaByBodySearch(
      prisma,
      scoped,
      bodySearchQuery,
    );
  }

  const userQuery = userSearchQuery.trim().toLowerCase();
  if (userQuery) {
    scoped = scoped.filter((row) =>
      feedbackAuthorLabel(row).toLowerCase().includes(userQuery),
    );
  }

  if (viewEnvFilter !== "all") {
    scoped = scoped.filter((row) => (row.envKey ?? "") === viewEnvFilter);
  }

  if (promptQualityFilter !== "all") {
    scoped = scoped.filter((row) =>
      matchesPromptQualityFilter(row.extra, promptQualityFilter),
    );
  }

  if (qaOutcomeFilter !== "all") {
    scoped = scoped.filter((row) =>
      matchesFeedbackQaOutcomeFilter(getFeedbackQaOutcome(row.extra), qaOutcomeFilter),
    );
  }

  if (writerHelpfulFilter !== "all") {
    scoped = scoped.filter((row) =>
      matchesFeedbackWriterHelpfulFilter(
        getFeedbackWriterHelpful(row.extra),
        writerHelpfulFilter,
      ),
    );
  }

  const viewEnvOptions = Array.from(
    new Set(
      scoped
        .map((row) => row.envKey?.trim())
        .filter((env): env is string => Boolean(env)),
    ),
  ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

  const userOptions = Array.from(
    new Set(scoped.map((row) => feedbackAuthorLabel(row))),
  ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

  const pendingInScope = scoped.filter((row) => row.score == null).length;
  const sortedMeta = sortFeedbackMetaRows(scoped, sort, order);

  const totalFiltered = sortedMeta.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / perPage));
  const pageClamped = Math.min(Math.max(1, page), totalPages);
  const start = (pageClamped - 1) * perPage;
  const pageIds = sortedMeta.slice(start, start + perPage).map((row) => row.id);

  const fullRows =
    pageIds.length === 0
      ? []
      : await prisma.feedback.findMany({
          where: { id: { in: pageIds } },
        });

  const orderIndex = new Map(pageIds.map((id, idx) => [id, idx] as const));
  fullRows.sort(
    (a, b) => (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0),
  );

  const rows: FeedbackRow[] = fullRows.map((row) => ({
    id: row.id,
    body: row.body,
    score: row.score,
    rationale: row.rationale,
    analyzedAt: row.analyzedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    sourceFeedbackId: row.sourceFeedbackId,
    taskKey: row.taskKey,
    projectKey: row.projectKey,
    envKey: row.envKey,
    createdById: row.createdById,
    createdByName: row.createdByName,
    createdByEmail: row.createdByEmail,
    promptQualityRating: parseFeedbackPromptQualityRating(row.extra),
    promptQualityRatingDisplay: promptQualityRatingDisplayLabel(row.extra),
    qaOutcome: getFeedbackQaOutcome(row.extra),
    isPositive: parseExplicitIsPositive(row.extra),
    writerHelpful: getFeedbackWriterHelpful(row.extra),
    rejectionReasonLabel: getFeedbackRejectionReasonLabel(row.extra),
  }));

  return {
    rows,
    projectFilterOptions,
    envFilterOptions,
    viewEnvOptions,
    userOptions,
    totalFiltered,
    page: pageClamped,
    perPage,
    totalPages,
    pendingInScope,
  };
}
