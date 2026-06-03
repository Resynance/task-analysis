import type { PrismaClient } from "@/generated/prisma/client";
import {
  buildUserProfileById,
  resolveAuthorContact,
} from "@/lib/author-contact-resolve";
import { canonicalKeyFromPromptExtra } from "@/lib/explore/creator-from-extra";
import { extractPromptTextFromRow } from "@/lib/prompt-body-extract";
import {
  filterRowsByEffectiveEnv,
  filterRowsByEffectiveProject,
} from "@/lib/filter-prompts-by-scope";
import {
  fetchPromptLibraryMeta,
  type PromptLibraryMetaRow,
} from "@/lib/prompt-library-page";
import type { PromptScopeRow } from "@/lib/prompt-scope-fields";
import {
  enrichPromptScopeRows,
  getEffectiveProjectKey,
} from "@/lib/prompt-scope-fields";
import {
  findPromptSimilarityPairs,
  findPromptSimilarityPairsCross,
  indexPromptBodies,
  maxPromptSimilarityInBucket,
} from "@/lib/prompt-text-similarity";
import type { EnvFilter } from "@/lib/task-environment";
import {
  buildEnvFilterOptionsFromRows,
  envFilterInList,
  getEnvFilterShortLabel,
  parseEnvFilter,
} from "@/lib/task-environment";
import type { ProjectFilter } from "@/lib/task-project";
import {
  buildProjectFilterOptionsFromRows,
  getProjectFilterShortLabel,
  isTryoutsImportProject,
  parseProjectFilter,
  projectFilterInList,
  TRYOUTS_PROJECT_SLUG,
} from "@/lib/task-project";
import { lifecycleMatchesFilter } from "@/lib/task-lifecycle-filter";
import type { UserLookupProfile } from "@/lib/users-lookup";

/** Only tasks whose import metadata has `task_lifecycle_status` = production (case-insensitive). */
const PRODUCTION_LIFECYCLE_FILTER = "production";

export type PromptSimilarityScope = "environment" | "user";

export type PromptSimilarityPairRow = {
  promptAId: string;
  promptBId: string;
  sourceKeyA: string | null;
  sourceKeyB: string | null;
  authorKeyA: string;
  authorKeyB: string;
  authorEmailA: string | null;
  authorEmailB: string | null;
  authorNameA: string | null;
  authorNameB: string | null;
  authorLabelA: string;
  authorLabelB: string;
  jaccardPercent: number;
  previewA: string;
  previewB: string;
};

export type PromptSimilarityAuthorSummary = {
  authorKey: string;
  authorLabel: string;
  promptCount: number;
  pairCount: number;
};

export type PromptSimilarityScopeDiagnostics = {
  libraryTotal: number;
  matchProjectCount: number;
  /** Project + environment, any lifecycle. */
  matchProjectEnvCount: number;
  /** Project + environment + production lifecycle. */
  matchProductionCount: number;
  nonProductionExcludedCount: number;
  tryoutsExcludedCount: number;
  /** Distinct env keys in the selected project (production only). */
  envCountsInProject: Array<{ envKey: string; count: number }>;
};

export type PromptSimilarityCheckResult = {
  scope: PromptSimilarityScope;
  projectFilter: ProjectFilter;
  envFilter: EnvFilter;
  minJaccardPercent: number;
  /** When set, only this user's tasks were compared against the rest. */
  targetUserId: string | null;
  targetUserLabel: string | null;
  targetUserTaskCount: number;
  datasetTaskCount: number;
  scopeDiagnostics: PromptSimilarityScopeDiagnostics;
  promptCount: number;
  /** Prompts with enough text to compare (≥1 token after normalization). */
  comparablePromptCount: number;
  /** In scope but no extractable prompt text (empty body and no extra fallback). */
  emptyTextCount: number;
  pairsCompared: number;
  pairCount: number;
  cappedPairs: boolean;
  skippedTryouts: boolean;
  /** Highest overlap in scope when no pair met the threshold (null if fewer than 2 comparable). */
  maxOverlapPercent: number | null;
  pairs: PromptSimilarityPairRow[];
  authorSummaries: PromptSimilarityAuthorSummary[];
};

export type PromptSimilarityAuthorOption = {
  id: string;
  label: string;
  taskCount: number;
};

export type PromptSimilarityCheckPageData = {
  libraryTotal: number;
  projectFilterOptions: ProjectFilter[];
  envFilterOptions: EnvFilter[];
  authorOptions: PromptSimilarityAuthorOption[];
  requestedProject: ProjectFilter;
  requestedEnv: EnvFilter;
  requestedScope: PromptSimilarityScope;
  requestedMinPercent: number;
  /** When set, only this user's tasks are compared against the rest of the dataset. */
  targetUserId: string | null;
  /** When true, rows from the tryouts import are included (default on for tryouts project). */
  includeTryouts: boolean;
  canRun: boolean;
  runBlockedReason: string | null;
  result: PromptSimilarityCheckResult | null;
};

export type PromptSimilarityProjectReportSection = {
  envFilter: EnvFilter;
  envLabel: string;
  result: PromptSimilarityCheckResult;
};

export type PromptSimilarityProjectReport = {
  projectFilter: ProjectFilter;
  projectLabel: string;
  scope: PromptSimilarityScope;
  scopeLabel: string;
  minJaccardPercent: number;
  includeTryouts: boolean;
  generatedAtIso: string;
  libraryTotal: number;
  sections: PromptSimilarityProjectReportSection[];
};

function parseIncludeTryouts(
  raw: string | string[] | undefined,
  projectFilter: ProjectFilter,
): boolean {
  if (projectFilter === TRYOUTS_PROJECT_SLUG) return true;
  const v = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return v === "1" || v === "true" || v === "yes";
}

function rowIsTryoutsImport(row: {
  projectKey: string;
  extra?: unknown;
}): boolean {
  return isTryoutsImportProject(getEffectiveProjectKey(row));
}

function isProductionLifecycle(extra: unknown): boolean {
  return lifecycleMatchesFilter(extra, PRODUCTION_LIFECYCLE_FILTER);
}

function envCountsForProject(
  rows: ReturnType<typeof enrichPromptScopeRows>,
  projectFilter: ProjectFilter,
): Array<{ envKey: string; count: number }> {
  const inProject = filterRowsByEffectiveProject(rows, projectFilter).filter((r) =>
    isProductionLifecycle(r.extra),
  );
  const counts = new Map<string, number>();
  for (const row of inProject) {
    const label = row.effectiveEnvKey?.trim() || "(no env)";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([envKey, count]) => ({ envKey, count }))
    .sort((a, b) => b.count - a.count || a.envKey.localeCompare(b.envKey));
}

const DEFAULT_MIN_PERCENT = 25;
const MAX_PAIR_RESULTS = 250;
/** Above this count we still run but warn in UI — pairwise is O(n²) per bucket. */
export const PROMPT_SIMILARITY_SOFT_CAP = 1200;

const MIN_BODY_CHARS = 8;
const PREVIEW_CHARS = 200;

function textPreview(text: string): string {
  const t = text.trim();
  return t.length > PREVIEW_CHARS ? `${t.slice(0, PREVIEW_CHARS).trim()}…` : t;
}

function parseMinPercent(raw: string | string[] | undefined): number {
  const s = typeof raw === "string" ? raw.trim() : "";
  const n = Number.parseInt(s, 10);
  if (!Number.isFinite(n)) return DEFAULT_MIN_PERCENT;
  return Math.max(10, Math.min(95, n));
}

export function parseSimilarityScope(
  raw: string | string[] | undefined,
): PromptSimilarityScope {
  return raw === "user" ? "user" : "environment";
}

export function parseTargetUserId(
  raw: string | string[] | undefined,
): string | null {
  const v = typeof raw === "string" ? raw.trim() : "";
  return v || null;
}

function collectAuthorOptions(
  enriched: EnrichedPromptMeta[],
  profileById: Map<string, UserLookupProfile>,
): PromptSimilarityAuthorOption[] {
  const production = enriched.filter((r) => isProductionLifecycle(r.extra));

  const counts = new Map<string, number>();
  for (const row of production) {
    const key = canonicalKeyFromPromptExtra(row.extra);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([authorKey, taskCount]) => {
      const userId = authorKey.startsWith("id:") ? authorKey.slice(3) : null;
      const profile = userId ? profileById.get(userId.toLowerCase()) : undefined;
      const label = profile?.fullName ?? userId ?? authorKey;
      return { id: authorKey, label, taskCount };
    })
    .filter((opt) => opt.id !== "unknown")
    .sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
    );
}

function isConcreteProject(filter: ProjectFilter): boolean {
  return filter !== "all";
}

function isConcreteEnv(filter: EnvFilter): boolean {
  return filter !== "all";
}

type PromptRow = {
  id: string;
  body: string;
  comparableText: string;
  sourceKey: string | null;
  projectKey: string;
  envKey: string | null;
  extra: unknown;
};

function buildPairRows(
  pairs: Array<{ idA: string; idB: string; jaccard: number }>,
  byId: Map<string, PromptRow>,
  profileById: Map<string, UserLookupProfile>,
): PromptSimilarityPairRow[] {
  return pairs
    .map((pair) => {
      const a = byId.get(pair.idA);
      const b = byId.get(pair.idB);
      if (!a || !b) return null;
      const authorKeyA = canonicalKeyFromPromptExtra(a.extra);
      const authorKeyB = canonicalKeyFromPromptExtra(b.extra);
      const contactA = resolveAuthorContact(authorKeyA, a.extra, profileById);
      const contactB = resolveAuthorContact(authorKeyB, b.extra, profileById);
      return {
        promptAId: a.id,
        promptBId: b.id,
        sourceKeyA: a.sourceKey,
        sourceKeyB: b.sourceKey,
        authorKeyA,
        authorKeyB,
        authorEmailA: contactA.email,
        authorEmailB: contactB.email,
        authorNameA: contactA.name,
        authorNameB: contactB.name,
        authorLabelA: contactA.label,
        authorLabelB: contactB.label,
        jaccardPercent: Math.round(pair.jaccard * 1000) / 10,
        previewA: textPreview(extractPromptTextFromRow(a)),
        previewB: textPreview(extractPromptTextFromRow(b)),
      };
    })
    .filter((row): row is PromptSimilarityPairRow => row != null);
}

type BucketCompareResult = {
  pairs: Array<{ idA: string; idB: string; jaccard: number }>;
  indexedCount: number;
  maxSimilarity: number | null;
};

function compareWithinBucket(
  rows: Array<PromptRow & { comparableText: string }>,
  minJaccard: number,
): BucketCompareResult {
  const indexed = indexPromptBodies(
    rows.map((r) => ({ id: r.id, body: r.comparableText })),
    MIN_BODY_CHARS,
  );
  return {
    pairs: findPromptSimilarityPairs(indexed, {
      minJaccard,
      maxPairs: MAX_PAIR_RESULTS,
    }),
    indexedCount: indexed.length,
    maxSimilarity: maxPromptSimilarityInBucket(indexed),
  };
}

type RunSimilarityOptions = {
  targetUserId?: string | null;
  targetUserLabel?: string | null;
};

function runSimilarityOnRows(
  rows: PromptRow[],
  scope: PromptSimilarityScope,
  minJaccard: number,
  profileById: Map<string, UserLookupProfile>,
  options?: RunSimilarityOptions,
): Omit<
  PromptSimilarityCheckResult,
  | "projectFilter"
  | "envFilter"
  | "minJaccardPercent"
  | "emptyTextCount"
  | "scopeDiagnostics"
> {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const targetUserId = options?.targetUserId?.trim() || null;
  let rawPairs: Array<{ idA: string; idB: string; jaccard: number }> = [];
  let pairsCompared = 0;
  let comparablePromptCount = 0;
  let maxSimilarity: number | null = null;
  const authorSummaries: PromptSimilarityAuthorSummary[] = [];
  let targetUserTaskCount = 0;
  let datasetTaskCount = 0;

  const noteBucketStats = (bucket: BucketCompareResult) => {
    comparablePromptCount += bucket.indexedCount;
    if (bucket.maxSimilarity != null) {
      maxSimilarity =
        maxSimilarity == null
          ? bucket.maxSimilarity
          : Math.max(maxSimilarity, bucket.maxSimilarity);
    }
  };

  if (targetUserId) {
    const targetKey = `id:${targetUserId.toLowerCase()}`;
    const userRows = rows.filter(
      (r) => canonicalKeyFromPromptExtra(r.extra) === targetKey,
    );
    const otherRows = rows.filter(
      (r) => canonicalKeyFromPromptExtra(r.extra) !== targetKey,
    );
    targetUserTaskCount = userRows.length;
    datasetTaskCount = otherRows.length;

    const userIndexed = indexPromptBodies(
      userRows.map((r) => ({ id: r.id, body: r.comparableText })),
      MIN_BODY_CHARS,
    );
    const otherIndexed = indexPromptBodies(
      otherRows.map((r) => ({ id: r.id, body: r.comparableText })),
      MIN_BODY_CHARS,
    );
    comparablePromptCount = userIndexed.length + otherIndexed.length;
    pairsCompared = userIndexed.length * otherIndexed.length;
    rawPairs = findPromptSimilarityPairsCross(userIndexed, otherIndexed, {
      minJaccard,
      maxPairs: MAX_PAIR_RESULTS,
    });
  } else if (scope === "environment") {
    const eligible = rows.filter((r) => r.comparableText.length >= MIN_BODY_CHARS);
    const n = eligible.length;
    pairsCompared = (n * (n - 1)) / 2;
    datasetTaskCount = rows.length;
    const bucket = compareWithinBucket(rows, minJaccard);
    rawPairs = bucket.pairs;
    noteBucketStats(bucket);
  } else {
    datasetTaskCount = rows.length;
    const byAuthor = new Map<string, PromptRow[]>();
    for (const row of rows) {
      const key = canonicalKeyFromPromptExtra(row.extra);
      const list = byAuthor.get(key) ?? [];
      list.push(row);
      byAuthor.set(key, list);
    }
    for (const [authorKey, bucketRows] of byAuthor) {
      const eligible = bucketRows.filter((r) => r.comparableText.length >= MIN_BODY_CHARS);
      const n = eligible.length;
      if (n < 2) continue;
      pairsCompared += (n * (n - 1)) / 2;
      const bucket = compareWithinBucket(bucketRows, minJaccard);
      noteBucketStats(bucket);
      if (bucket.pairs.length > 0) {
        const sampleExtra = bucketRows[0]?.extra;
        const contact = resolveAuthorContact(authorKey, sampleExtra, profileById);
        authorSummaries.push({
          authorKey,
          authorLabel: contact.label,
          promptCount: bucketRows.length,
          pairCount: bucket.pairs.length,
        });
      }
      rawPairs.push(...bucket.pairs);
    }
    rawPairs.sort(
      (x, y) => y.jaccard - x.jaccard || x.idA.localeCompare(y.idA),
    );
    rawPairs = rawPairs.slice(0, MAX_PAIR_RESULTS);
    authorSummaries.sort((a, b) => b.pairCount - a.pairCount || a.authorLabel.localeCompare(b.authorLabel));
  }

  const pairs = buildPairRows(rawPairs, byId, profileById);

  return {
    scope,
    targetUserId,
    targetUserLabel: options?.targetUserLabel || null,
    targetUserTaskCount,
    datasetTaskCount,
    promptCount: rows.length,
    comparablePromptCount,
    pairsCompared,
    pairCount: pairs.length,
    cappedPairs: rawPairs.length >= MAX_PAIR_RESULTS,
    skippedTryouts: false,
    maxOverlapPercent:
      maxSimilarity == null ? null : Math.round(maxSimilarity * 1000) / 10,
    pairs,
    authorSummaries,
  };
}

type EnrichedPromptMeta = PromptLibraryMetaRow & PromptScopeRow;

async function executePromptSimilarityCheck(
  prisma: PrismaClient,
  opts: {
    enriched: EnrichedPromptMeta[];
    libraryTotal: number;
    projectFilter: ProjectFilter;
    envFilter: EnvFilter;
    scope: PromptSimilarityScope;
    minJaccardPercent: number;
    includeTryouts: boolean;
    profileById: Map<string, UserLookupProfile>;
    targetUserId?: string | null;
    targetUserLabel?: string | null;
  },
): Promise<PromptSimilarityCheckResult> {
  const {
    enriched,
    libraryTotal,
    projectFilter,
    envFilter,
    scope,
    minJaccardPercent,
    includeTryouts,
    profileById,
  } = opts;
  const excludeTryoutsImports = !includeTryouts;
  const byProject = filterRowsByEffectiveProject(enriched, projectFilter);
  const byProjectEnv = filterRowsByEffectiveEnv(byProject, envFilter);
  const scopedMeta = byProjectEnv.filter((r) => isProductionLifecycle(r.extra));
  const scopeDiagnostics: PromptSimilarityScopeDiagnostics = {
    libraryTotal,
    matchProjectCount: byProject.length,
    matchProjectEnvCount: byProjectEnv.length,
    matchProductionCount: scopedMeta.length,
    nonProductionExcludedCount: byProjectEnv.length - scopedMeta.length,
    tryoutsExcludedCount: 0,
    envCountsInProject: envCountsForProject(enriched, projectFilter),
  };
  const ids = scopedMeta.map((r) => r.id);
  const bodies =
    ids.length > 0
      ? await prisma.prompt.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            body: true,
            sourceKey: true,
            projectKey: true,
            envKey: true,
            extra: true,
          },
        })
      : [];

  const tryoutsExcludedCount = excludeTryoutsImports
    ? bodies.filter((r) => rowIsTryoutsImport(r)).length
    : 0;
  scopeDiagnostics.tryoutsExcludedCount = tryoutsExcludedCount;

  const rows = bodies
    .filter((r) => !excludeTryoutsImports || !rowIsTryoutsImport(r))
    .map((r) => ({
      ...r,
      comparableText: extractPromptTextFromRow(r),
    }));
  const emptyTextCount = rows.filter((r) => r.comparableText.length === 0).length;
  const minJaccard = minJaccardPercent / 100;
  const partial = runSimilarityOnRows(rows, scope, minJaccard, profileById, {
    targetUserId: opts.targetUserId,
    targetUserLabel: opts.targetUserLabel,
  });
  return {
    ...partial,
    emptyTextCount,
    scopeDiagnostics,
    skippedTryouts: excludeTryoutsImports,
    projectFilter,
    envFilter,
    minJaccardPercent,
  };
}

export async function loadPromptSimilarityProjectReport(
  prisma: PrismaClient,
  searchParams: Record<string, string | string[] | undefined>,
  userProfiles: UserLookupProfile[],
): Promise<PromptSimilarityProjectReport | null> {
  const profileById = buildUserProfileById(userProfiles);
  const meta = await fetchPromptLibraryMeta(prisma);
  const enriched = enrichPromptScopeRows(meta);
  const scopeRows = enriched.map((r) => ({
    projectKey: r.effectiveProjectKey,
    envKey: r.effectiveEnvKey,
  }));
  const projectFilterOptions = buildProjectFilterOptionsFromRows(scopeRows).filter(
    (p) => p !== "all",
  );
  const requestedProject = parseProjectFilter(searchParams);
  const projectFilter =
    requestedProject !== "all" && projectFilterInList(projectFilterOptions, requestedProject)
      ? requestedProject
      : "all";

  if (!isConcreteProject(projectFilter)) {
    return null;
  }

  const scope = parseSimilarityScope(searchParams.scope);
  const minJaccardPercent = parseMinPercent(searchParams.min);
  const includeTryouts = parseIncludeTryouts(searchParams.includeTryouts, projectFilter);
  const envFilterOptions = buildEnvFilterOptionsFromRows(scopeRows, projectFilter).filter(
    (e) => e !== "all",
  );

  const sections: PromptSimilarityProjectReportSection[] = [];
  for (const envFilter of envFilterOptions) {
    const result = await executePromptSimilarityCheck(prisma, {
      enriched,
      libraryTotal: meta.length,
      projectFilter,
      envFilter,
      scope,
      minJaccardPercent,
      includeTryouts,
      profileById,
    });
    sections.push({
      envFilter,
      envLabel: getEnvFilterShortLabel(envFilter),
      result,
    });
  }

  return {
    projectFilter,
    projectLabel: getProjectFilterShortLabel(projectFilter),
    scope,
    scopeLabel: formatSimilarityScopeLabel(scope),
    minJaccardPercent,
    includeTryouts,
    generatedAtIso: new Date().toISOString(),
    libraryTotal: meta.length,
    sections,
  };
}

export async function loadPromptSimilarityCheckPage(
  prisma: PrismaClient,
  searchParams: Record<string, string | string[] | undefined>,
  userProfiles: UserLookupProfile[],
): Promise<PromptSimilarityCheckPageData> {
  const profileById = buildUserProfileById(userProfiles);
  const meta = await fetchPromptLibraryMeta(prisma);
  const enriched = enrichPromptScopeRows(meta);
  const scopeRows = enriched.map((r) => ({
    projectKey: r.effectiveProjectKey,
    envKey: r.effectiveEnvKey,
  }));
  const projectFilterOptions = buildProjectFilterOptionsFromRows(scopeRows).filter(
    (p) => p !== "all",
  );
  const requestedProject = parseProjectFilter(searchParams);
  const projectFilter =
    requestedProject !== "all" && projectFilterInList(projectFilterOptions, requestedProject)
      ? requestedProject
      : "all";

  const envFilterOptions = buildEnvFilterOptionsFromRows(scopeRows, projectFilter).filter(
    (e) => e !== "all",
  );
  const requestedEnv = parseEnvFilter(searchParams);
  const envFilter =
    requestedEnv !== "all" && envFilterInList(envFilterOptions, requestedEnv)
      ? requestedEnv
      : "all";

  const scope = parseSimilarityScope(searchParams.scope);
  const requestedMinPercent = parseMinPercent(searchParams.min);
  const includeTryouts = parseIncludeTryouts(searchParams.includeTryouts, projectFilter);

  const authorOptions = collectAuthorOptions(enriched, profileById);
  const rawTargetUser = parseTargetUserId(searchParams.targetUser);
  const targetUserId =
    rawTargetUser && authorOptions.some((o) => o.id === rawTargetUser)
      ? rawTargetUser
      : null;
  const targetUserLabel =
    targetUserId
      ? (authorOptions.find((o) => o.id === targetUserId)?.label ?? null)
      : null;

  const scopeRequired = !targetUserId;
  const canRun = scopeRequired
    ? isConcreteProject(projectFilter) && isConcreteEnv(envFilter)
    : true;
  let runBlockedReason: string | null = null;
  if (scopeRequired && !isConcreteProject(projectFilter)) {
    runBlockedReason = "Choose a project to compare prompts.";
  } else if (scopeRequired && !isConcreteEnv(envFilter)) {
    runBlockedReason = "Choose an environment to compare prompts.";
  }

  let result: PromptSimilarityCheckResult | null = null;
  if (canRun) {
    result = await executePromptSimilarityCheck(prisma, {
      enriched,
      libraryTotal: meta.length,
      projectFilter,
      envFilter,
      scope,
      minJaccardPercent: requestedMinPercent,
      includeTryouts,
      profileById,
      targetUserId: targetUserId
        ? (targetUserId.startsWith("id:") ? targetUserId.slice(3) : targetUserId)
        : null,
      targetUserLabel,
    });
  }

  return {
    libraryTotal: meta.length,
    projectFilterOptions,
    envFilterOptions,
    authorOptions,
    requestedProject: projectFilter,
    requestedEnv: envFilter,
    requestedScope: scope,
    requestedMinPercent,
    targetUserId,
    includeTryouts,
    canRun,
    runBlockedReason,
    result,
  };
}

export {
  similarityCheckProjectReportHref,
  similarityCheckProjectReportPrintHref,
  similarityCheckQueryString,
} from "@/lib/prompt-similarity-check-url";

export function formatSimilarityScopeLabel(scope: PromptSimilarityScope): string {
  return scope === "user"
    ? "Per author (within each writer)"
    : "Environment (all authors)";
}

export {
  getEnvFilterShortLabel,
  getProjectFilterShortLabel,
};
