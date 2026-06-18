import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  buildUserProfileById,
  resolveAuthorContact,
} from "@/lib/author-contact-resolve";
import { canonicalKeyFromPromptExtra } from "@/lib/explore/creator-from-extra";
import { extractOuterJsonObject } from "@/lib/extract-outer-json-object";
import { filterRowsByEffectiveProject } from "@/lib/filter-prompts-by-scope";
import { chatCompletionCreateAudited, getChatCompletionMessageText, getChatModel } from "@/lib/llm";
import {
  resolveLlmConfig,
  supportsChatJsonObjectResponseFormat,
  type ResolvedLlmConfig,
} from "@/lib/llm-config";
import { extractPromptTextFromRow } from "@/lib/prompt-body-extract";
import {
  fetchPromptLibraryMeta,
  type PromptLibraryMetaRow,
} from "@/lib/prompt-library-page";
import {
  enrichPromptScopeRows,
  getEffectiveEnvKey,
} from "@/lib/prompt-scope-fields";
import { resolvePromptUserStory } from "@/lib/resolve-prompt-user-story";
import {
  heuristicMisalignmentFlag,
  isMisalignedVerdict,
  promptUserStoryLexicalOverlapPercent,
  userStoryKeywordCoveragePercent,
} from "@/lib/task-user-story-alignment-heuristic";
import type {
  TaskUserStoryAlignmentEnvBreakdown,
  TaskUserStoryAlignmentLlmResult,
  TaskUserStoryAlignmentPageData,
  TaskUserStoryAlignmentReport,
  TaskUserStoryAlignmentRow,
  TaskUserStoryAlignmentVerdict,
} from "@/lib/task-user-story-alignment-types";
import { getEnvFilterShortLabel, parseEnvFilter } from "@/lib/task-environment";
import { isTaskUserStoryAlignmentScopedRow } from "@/lib/task-user-story-alignment-scope";
import {
  buildProjectFilterOptionsFromRows,
  getProjectFilterShortLabel,
  isTryoutsImportProject,
  parseProjectFilter,
  projectFilterInList,
  type ProjectFilter,
} from "@/lib/task-project";
import type { UserLookupProfile } from "@/lib/users-lookup";

export type {
  TaskUserStoryAlignmentLlmResult,
  TaskUserStoryAlignmentPageData,
  TaskUserStoryAlignmentReport,
  TaskUserStoryAlignmentRow,
  TaskUserStoryAlignmentSummary,
  TaskUserStoryAlignmentVerdict,
} from "@/lib/task-user-story-alignment-types";

const LOAD_LIMIT = 400;
const PREVIEW_CHARS = 220;
const DEFAULT_MIN_KEYWORD_COVERAGE_PERCENT = 20;
const LLM_TASK_LIMIT = 48;
const LLM_BATCH_SIZE = 4;
const LLM_EXCERPT_CHARS = 1800;

const alignmentVerdictSchema = z.enum(["strong", "partial", "weak", "contradicts"]);

const llmTaskSchema = z.object({
  prompt_id: z.string(),
  alignment: alignmentVerdictSchema,
  rationale: z.string().min(1).max(1200),
  missing_from_prompt: z.array(z.string().max(400)).max(8).default([]),
  unsupported_in_prompt: z.array(z.string().max(400)).max(8).default([]),
});

const llmResponseSchema = z.object({
  tasks: z.array(llmTaskSchema).max(LLM_TASK_LIMIT),
});

function previewText(text: string, max = PREVIEW_CHARS): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}…`;
}

function parseMinKeywordCoverage(
  raw: string | string[] | undefined,
): number {
  const value = typeof raw === "string" ? Number.parseInt(raw.trim(), 10) : Number.NaN;
  if (!Number.isFinite(value)) return DEFAULT_MIN_KEYWORD_COVERAGE_PERCENT;
  return Math.min(80, Math.max(5, value));
}

function isConcreteProject(projectFilter: ProjectFilter): boolean {
  return projectFilter !== "all";
}

function envLabelFromKey(envKey: string | null): string {
  if (!envKey?.trim()) return "No env key";
  return getEnvFilterShortLabel(parseEnvFilter({ env: envKey }));
}

function scopeDiagnosticsForRows(
  rows: Array<{ extra: unknown; effectiveProjectKey: string }>,
): {
  matchProjectCount: number;
  productionCount: number;
  excludedNonProductionCount: number;
  tryoutsExcludedCount: number;
} {
  let productionCount = 0;
  let tryoutsExcludedCount = 0;
  for (const row of rows) {
    if (isTryoutsImportProject(row.effectiveProjectKey)) {
      tryoutsExcludedCount += 1;
      continue;
    }
    if (isTaskUserStoryAlignmentScopedRow({
      extra: row.extra,
      projectKey: row.effectiveProjectKey,
    })) {
      productionCount += 1;
    }
  }
  return {
    matchProjectCount: rows.length,
    productionCount,
    excludedNonProductionCount: rows.length - productionCount - tryoutsExcludedCount,
    tryoutsExcludedCount,
  };
}

function buildEnvBreakdown(
  withStoryRows: TaskUserStoryAlignmentRow[],
  missingStoryRows: TaskUserStoryAlignmentRow[],
): TaskUserStoryAlignmentEnvBreakdown[] {
  const all = [...withStoryRows, ...missingStoryRows];
  const byEnv = new Map<string, TaskUserStoryAlignmentRow[]>();
  for (const row of all) {
    const key = row.envKey?.trim().toLowerCase() || "";
    const bucket = byEnv.get(key) ?? [];
    bucket.push(row);
    byEnv.set(key, bucket);
  }

  return [...byEnv.entries()]
    .map(([envKeyRaw, envRows]) => {
      const envKey = envKeyRaw || null;
      const withStory = envRows.filter((row) => row.userStory);
      const missingStory = envRows.filter((row) => !row.userStory);
      const llmReviewed = withStory.filter((row) => row.llm);
      return {
        envKey,
        envLabel: envLabelFromKey(envKey),
        scopedTaskCount: envRows.length,
        withUserStoryCount: withStory.length,
        missingUserStoryCount: missingStory.length,
        heuristicFlagCount: withStory.filter((row) => row.heuristicFlag).length,
        llmReviewedCount: llmReviewed.length,
        misalignedCount: llmReviewed.filter((row) =>
          isMisalignedVerdict(row.llm?.alignment),
        ).length,
      };
    })
    .sort(
      (a, b) =>
        b.scopedTaskCount - a.scopedTaskCount ||
        a.envLabel.localeCompare(b.envLabel, undefined, { sensitivity: "base" }),
    );
}

async function loadScopedPromptRows(
  prisma: PrismaClient,
  input: {
    projectFilter: ProjectFilter;
  },
): Promise<{
  rows: Array<PromptLibraryMetaRow & { body: string }>;
  truncated: boolean;
  scopeDiagnostics: ReturnType<typeof scopeDiagnosticsForRows>;
}> {
  const meta = await fetchPromptLibraryMeta(prisma);
  let scoped = enrichPromptScopeRows(meta);
  scoped = filterRowsByEffectiveProject(scoped, input.projectFilter);
  const scopeDiagnostics = scopeDiagnosticsForRows(scoped);
  scoped = scoped.filter((row) =>
    isTaskUserStoryAlignmentScopedRow({
      extra: row.extra,
      projectKey: row.effectiveProjectKey,
    }),
  );

  const ids = scoped.map((row) => row.id);
  if (ids.length === 0) {
    return { rows: [], truncated: false, scopeDiagnostics };
  }

  const truncated = ids.length > LOAD_LIMIT;
  const limitedIds = truncated ? ids.slice(0, LOAD_LIMIT) : ids;
  const bodies = await prisma.prompt.findMany({
    where: { id: { in: limitedIds } },
    select: { id: true, body: true },
  });
  const bodyById = new Map(bodies.map((row) => [row.id, row.body]));
  const rows = scoped
    .filter((row) => limitedIds.includes(row.id))
    .map((row) => ({
      ...row,
      body: bodyById.get(row.id) ?? "",
    }))
    .filter((row) => extractPromptTextFromRow(row).trim().length > 0);

  return { rows, truncated, scopeDiagnostics };
}

function buildAlignmentRow(
  row: PromptLibraryMetaRow & { body: string },
  profileById: Map<string, UserLookupProfile>,
  minKeywordCoveragePercent: number,
): TaskUserStoryAlignmentRow {
  const authorKey = canonicalKeyFromPromptExtra(row.extra);
  const contact = resolveAuthorContact(authorKey, row.extra, profileById);
  const promptBody = extractPromptTextFromRow(row);
  const effectiveEnvKey = getEffectiveEnvKey(row);
  const { userStory, source } = resolvePromptUserStory(effectiveEnvKey, row.extra);
  const keywordCoveragePercent = userStory
    ? userStoryKeywordCoveragePercent(promptBody, userStory)
    : 0;
  const lexicalOverlapPercent = userStory
    ? promptUserStoryLexicalOverlapPercent(promptBody, userStory)
    : 0;

  return {
    promptId: row.id,
    sourceKey: row.sourceKey,
    authorKey,
    authorLabel: contact.label,
    projectKey: row.projectKey,
    envKey: effectiveEnvKey,
    envLabel: envLabelFromKey(effectiveEnvKey),
    promptBody,
    promptPreview: previewText(promptBody),
    userStory,
    userStorySource: source,
    userStoryPreview: userStory ? previewText(userStory) : null,
    keywordCoveragePercent,
    lexicalOverlapPercent,
    heuristicFlag: userStory
      ? heuristicMisalignmentFlag({
          keywordCoveragePercent,
          lexicalOverlapPercent,
          minKeywordCoveragePercent,
        })
      : false,
    llm: null,
  };
}

export async function buildTaskUserStoryAlignmentReport(
  prisma: PrismaClient,
  input: {
    projectFilter: ProjectFilter;
    minKeywordCoveragePercent?: number;
    userProfiles: UserLookupProfile[];
    llmRows?: TaskUserStoryAlignmentRow[] | null;
  },
): Promise<TaskUserStoryAlignmentReport> {
  const minKeywordCoveragePercent =
    input.minKeywordCoveragePercent ?? DEFAULT_MIN_KEYWORD_COVERAGE_PERCENT;
  const profileById = buildUserProfileById(input.userProfiles);
  const { rows: scopedRows, truncated, scopeDiagnostics } = await loadScopedPromptRows(
    prisma,
    { projectFilter: input.projectFilter },
  );

  const baseRows = scopedRows.map((row) =>
    buildAlignmentRow(row, profileById, minKeywordCoveragePercent),
  );
  const llmByPromptId = new Map(
    (input.llmRows ?? []).map((row) => [row.promptId, row.llm ?? null]),
  );
  const rows = baseRows.map((row) => ({
    ...row,
    llm: llmByPromptId.get(row.promptId) ?? row.llm ?? null,
  }));

  const withStory = rows.filter((row) => row.userStory);
  const missingStory = rows.filter((row) => !row.userStory);
  const heuristicFlagCount = withStory.filter((row) => row.heuristicFlag).length;
  const llmReviewed = withStory.filter((row) => row.llm);
  const misalignedCount = llmReviewed.filter((row) =>
    isMisalignedVerdict(row.llm?.alignment),
  ).length;

  const sortedWithStory = [...withStory].sort((a, b) => {
    const envCmp = a.envLabel.localeCompare(b.envLabel, undefined, { sensitivity: "base" });
    if (envCmp !== 0) return envCmp;
    if (a.heuristicFlag !== b.heuristicFlag) return a.heuristicFlag ? -1 : 1;
    if (a.keywordCoveragePercent !== b.keywordCoveragePercent) {
      return a.keywordCoveragePercent - b.keywordCoveragePercent;
    }
    return (a.sourceKey ?? a.promptId).localeCompare(b.sourceKey ?? b.promptId);
  });

  const sortedMissingStory = [...missingStory].sort((a, b) =>
    a.envLabel.localeCompare(b.envLabel, undefined, { sensitivity: "base" }),
  );

  return {
    projectFilter: input.projectFilter,
    projectLabel: getProjectFilterShortLabel(input.projectFilter),
    minKeywordCoveragePercent,
    summary: {
      scopedTaskCount: rows.length,
      withUserStoryCount: withStory.length,
      missingUserStoryCount: missingStory.length,
      heuristicFlagCount,
      llmReviewedCount: llmReviewed.length,
      misalignedCount,
      scopeDiagnostics,
    },
    envBreakdown: buildEnvBreakdown(sortedWithStory, sortedMissingStory),
    missingStory: sortedMissingStory,
    rows: sortedWithStory,
    loadLimit: LOAD_LIMIT,
    truncated,
  };
}

export async function loadTaskUserStoryAlignmentPage(
  prisma: PrismaClient,
  searchParams: Record<string, string | string[] | undefined>,
  userProfiles: UserLookupProfile[],
): Promise<TaskUserStoryAlignmentPageData> {
  const meta = await fetchPromptLibraryMeta(prisma);
  const enriched = enrichPromptScopeRows(meta).filter((row) =>
    isTaskUserStoryAlignmentScopedRow({
      extra: row.extra,
      projectKey: row.effectiveProjectKey,
    }),
  );
  const scopeRows = enriched.map((row) => ({
    projectKey: row.effectiveProjectKey,
    envKey: row.effectiveEnvKey,
  }));
  const projectFilterOptions = buildProjectFilterOptionsFromRows(scopeRows).filter(
    (project) => project !== "all",
  );
  const requestedProject = parseProjectFilter(searchParams);
  const projectFilter =
    requestedProject !== "all" &&
    projectFilterInList(projectFilterOptions, requestedProject)
      ? requestedProject
      : "all";

  const scopeReady = isConcreteProject(projectFilter);
  const minKeywordCoveragePercent = parseMinKeywordCoverage(searchParams.minCoverage);

  const report = scopeReady
    ? await buildTaskUserStoryAlignmentReport(prisma, {
        projectFilter,
        minKeywordCoveragePercent,
        userProfiles,
      })
    : null;

  return {
    projectFilterOptions,
    requestedProject: projectFilter,
    scopeReady,
    report,
  };
}

const LLM_SYSTEM_PROMPT =
  "You compare evaluation task prompts against their user-story scenario text. " +
  "Judge whether the prompt asks the writer/recorder to perform work that fits the user story's product context, persona, and goals. " +
  "Flag misalignment when the prompt targets a different product, workflow, persona, or contradicts constraints implied by the user story. " +
  "Be specific and evidence-first. A prompt may be detailed without restating the user story verbatim.";

const LLM_RESPONSE_SHAPE = {
  tasks: [
    {
      prompt_id: "same id from input",
      alignment: "strong|partial|weak|contradicts",
      rationale: "one or two sentences",
      missing_from_prompt: ["user-story requirement not reflected in prompt"],
      unsupported_in_prompt: ["prompt asks for something the user story does not support"],
    },
  ],
};

async function analyzeAlignmentBatch(
  tasks: Array<{
    promptId: string;
    promptBody: string;
    userStory: string;
  }>,
  llmConfig: ResolvedLlmConfig,
): Promise<Map<string, TaskUserStoryAlignmentLlmResult>> {
  const userPayload = tasks.map((task) => ({
    prompt_id: task.promptId,
    user_story: task.userStory.slice(0, LLM_EXCERPT_CHARS),
    prompt: task.promptBody.slice(0, LLM_EXCERPT_CHARS),
  }));

  const completion = await chatCompletionCreateAudited(
    llmConfig,
    "task-user-story-alignment",
    {
      model: getChatModel(llmConfig),
      temperature: 0.2,
      max_tokens: 4000,
      messages: [
        { role: "system", content: LLM_SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            "Return compact valid JSON only:",
            JSON.stringify(LLM_RESPONSE_SHAPE),
            "Tasks:",
            JSON.stringify(userPayload),
          ].join("\n\n"),
        },
      ],
      ...(supportsChatJsonObjectResponseFormat(llmConfig)
        ? { response_format: { type: "json_object" as const } }
        : {}),
    },
  );

  const raw = getChatCompletionMessageText(completion.choices[0]?.message);
  if (!raw?.trim()) {
    throw new Error("Empty response from language model.");
  }

  const parsed = llmResponseSchema.parse(
    JSON.parse(extractOuterJsonObject(raw)) as unknown,
  );
  const out = new Map<string, TaskUserStoryAlignmentLlmResult>();
  for (const task of parsed.tasks) {
    out.set(task.prompt_id, {
      alignment: task.alignment,
      rationale: task.rationale.trim(),
      missingFromPrompt: task.missing_from_prompt,
      unsupportedInPrompt: task.unsupported_in_prompt,
    });
  }
  return out;
}

export async function runTaskUserStoryAlignmentLlm(
  prisma: PrismaClient,
  input: {
    projectFilter: ProjectFilter;
    minKeywordCoveragePercent?: number;
    userProfiles: UserLookupProfile[];
    onlyHeuristicFlags?: boolean;
    model?: string | null;
  },
): Promise<TaskUserStoryAlignmentReport> {
  const base = await buildTaskUserStoryAlignmentReport(prisma, {
    projectFilter: input.projectFilter,
    minKeywordCoveragePercent: input.minKeywordCoveragePercent,
    userProfiles: input.userProfiles,
  });

  const candidates = input.onlyHeuristicFlags
    ? base.rows.filter((row) => row.heuristicFlag)
    : base.rows;
  const toReview = candidates.slice(0, LLM_TASK_LIMIT);
  if (toReview.length === 0) {
    return base;
  }

  const llmConfig = await resolveLlmConfig(prisma);
  const { rows: scopedRows } = await loadScopedPromptRows(prisma, {
    projectFilter: input.projectFilter,
  });
  const bodyById = new Map(scopedRows.map((row) => [row.id, extractPromptTextFromRow(row)]));

  const llmResults = new Map<string, TaskUserStoryAlignmentLlmResult>();
  for (let i = 0; i < toReview.length; i += LLM_BATCH_SIZE) {
    const batch = toReview.slice(i, i + LLM_BATCH_SIZE);
    const payload = batch
      .map((row) => ({
        promptId: row.promptId,
        promptBody: bodyById.get(row.promptId) ?? "",
        userStory: row.userStory ?? "",
      }))
      .filter((row) => row.promptBody && row.userStory);
    if (payload.length === 0) continue;
    const batchResults = await analyzeAlignmentBatch(payload, llmConfig);
    for (const [promptId, result] of batchResults) {
      llmResults.set(promptId, result);
    }
  }

  const mergedRows = base.rows.map((row) => {
    const llm = llmResults.get(row.promptId);
    if (!llm) return row;
    return { ...row, llm };
  });

  return buildTaskUserStoryAlignmentReport(prisma, {
    projectFilter: input.projectFilter,
    minKeywordCoveragePercent: input.minKeywordCoveragePercent,
    userProfiles: input.userProfiles,
    llmRows: mergedRows,
  });
}
