import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  buildUserProfileById,
  resolveAuthorContact,
} from "@/lib/author-contact-resolve";
import { canonicalKeyFromPromptExtra } from "@/lib/explore/creator-from-extra";
import { extractOuterJsonObject } from "@/lib/extract-outer-json-object";
import {
  filterRowsByEffectiveEnv,
  filterRowsByEffectiveProject,
} from "@/lib/filter-prompts-by-scope";
import { chatCompletionCreateAudited, getChatCompletionMessageText, getChatModel } from "@/lib/llm";
import {
  assertLlmConfigured,
  resolveLlmConfig,
  supportsChatJsonObjectResponseFormat,
  type ResolvedLlmConfig,
} from "@/lib/llm-config";
import { extractPromptTextFromRow } from "@/lib/prompt-body-extract";
import {
  fetchPromptLibraryMeta,
  type PromptLibraryMetaRow,
} from "@/lib/prompt-library-page";
import { enrichPromptScopeRows, getEffectiveEnvKey } from "@/lib/prompt-scope-fields";
import {
  AI_DETECTION_LLM_TASK_LIMIT,
  AI_DETECTION_LOAD_LIMIT,
  AI_DETECTION_WINDOW_DAYS,
  type AiDetectionLlmResult,
  type AiDetectionPageData,
  type AiDetectionReport,
  type AiDetectionRisk,
  type AiDetectionScopeDiagnostics,
  type AiDetectionTaskRow,
} from "@/lib/ai-detection-types";
import { isAiDetectionScopedRow, promptCreatedAt } from "@/lib/ai-detection-scope";
import {
  loadAiDetectionResultsForPromptIds,
  loadAiDetectionResultsUpdatedAtIso,
  saveAiDetectionResults,
} from "@/lib/ai-detection-store";
import {
  buildEnvFilterOptionsFromRows,
  envFilterInList,
  getEnvFilterShortLabel,
  parseEnvFilter,
  type EnvFilter,
} from "@/lib/task-environment";
import {
  buildProjectFilterOptionsFromRows,
  getProjectFilterShortLabel,
  isTryoutsImportProject,
  parseProjectFilter,
  projectFilterInList,
  type ProjectFilter,
} from "@/lib/task-project";
import {
  getTaskLifecycleStatusFromExtra,
  isProductionLifecycleFromPromptExtra,
} from "@/lib/task-lifecycle";
import type { UserLookupProfile } from "@/lib/users-lookup";

export type {
  AiDetectionLlmResult,
  AiDetectionPageData,
  AiDetectionReport,
  AiDetectionRisk,
  AiDetectionTaskRow,
} from "@/lib/ai-detection-types";

export {
  AI_DETECTION_LLM_TASK_LIMIT,
  AI_DETECTION_LOAD_LIMIT,
  AI_DETECTION_WINDOW_DAYS,
} from "@/lib/ai-detection-types";

const PREVIEW_CHARS = 220;
const LLM_BATCH_SIZE = 4;
const LLM_EXCERPT_CHARS = 1200;

function previewText(text: string, max = PREVIEW_CHARS): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}…`;
}

function isConcreteProject(projectFilter: ProjectFilter): boolean {
  return projectFilter !== "all";
}

function envLabelFromKey(envKey: string | null): string {
  if (!envKey?.trim()) return "No env key";
  return getEnvFilterShortLabel(parseEnvFilter({ env: envKey }));
}

function activityWindow(now = new Date(), windowDays = AI_DETECTION_WINDOW_DAYS): {
  windowStart: Date;
  windowEnd: Date;
} {
  const windowEnd = now;
  const windowStart = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);
  return { windowStart, windowEnd };
}

function scopeDiagnosticsForRows(
  rows: Array<{ extra: unknown; effectiveProjectKey: string; sourceCreated: Date | null; createdAt: Date }>,
  windowStart: Date,
  windowEnd: Date,
): AiDetectionScopeDiagnostics {
  let productionCount = 0;
  let inWindowCount = 0;
  let tryoutsExcludedCount = 0;
  let excludedNonProductionCount = 0;
  let excludedOutsideWindowCount = 0;

  for (const row of rows) {
    if (isTryoutsImportProject(row.effectiveProjectKey)) {
      tryoutsExcludedCount += 1;
      continue;
    }
    const production = isProductionLifecycleFromPromptExtra(row.extra);
    if (!production) {
      excludedNonProductionCount += 1;
      continue;
    }
    productionCount += 1;
    const at = promptCreatedAt(row);
    if (at >= windowStart && at <= windowEnd) {
      inWindowCount += 1;
    } else {
      excludedOutsideWindowCount += 1;
    }
  }

  return {
    matchProjectEnvCount: rows.length,
    productionCount,
    inWindowCount,
    excludedNonProductionCount,
    tryoutsExcludedCount,
    excludedOutsideWindowCount,
    emptyBodyCount: 0,
  };
}

async function loadScopedPromptRows(
  prisma: PrismaClient,
  input: {
    projectFilter: ProjectFilter;
    envFilter: EnvFilter;
    windowStart: Date;
    windowEnd: Date;
  },
): Promise<{
  rows: Array<PromptLibraryMetaRow & { body: string }>;
  truncated: boolean;
  scopeDiagnostics: AiDetectionScopeDiagnostics;
}> {
  const meta = await fetchPromptLibraryMeta(prisma);
  let scoped = enrichPromptScopeRows(meta);
  scoped = filterRowsByEffectiveProject(scoped, input.projectFilter);
  scoped = filterRowsByEffectiveEnv(scoped, input.envFilter);

  const scopeDiagnostics = scopeDiagnosticsForRows(
    scoped,
    input.windowStart,
    input.windowEnd,
  );

  scoped = scoped.filter((row) =>
    isAiDetectionScopedRow({
      extra: row.extra,
      projectKey: row.effectiveProjectKey,
      sourceCreated: row.sourceCreated,
      createdAt: row.createdAt,
      windowStart: input.windowStart,
      windowEnd: input.windowEnd,
    }),
  );

  const ids = scoped.map((row) => row.id);
  if (ids.length === 0) {
    return { rows: [], truncated: false, scopeDiagnostics };
  }

  const truncated = ids.length > AI_DETECTION_LOAD_LIMIT;
  const limitedIds = truncated ? ids.slice(0, AI_DETECTION_LOAD_LIMIT) : ids;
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

  scopeDiagnostics.emptyBodyCount = limitedIds.length - rows.length;

  return { rows, truncated, scopeDiagnostics };
}

function buildTaskRow(
  row: PromptLibraryMetaRow & { body: string },
  profileById: Map<string, UserLookupProfile>,
): AiDetectionTaskRow {
  const authorKey = canonicalKeyFromPromptExtra(row.extra);
  const contact = resolveAuthorContact(authorKey, row.extra, profileById);
  const promptBody = extractPromptTextFromRow(row);
  const effectiveEnvKey = getEffectiveEnvKey(row);
  const createdAt = promptCreatedAt(row);

  return {
    promptId: row.id,
    sourceKey: row.sourceKey,
    authorKey,
    authorLabel: contact.label,
    authorUserId: contact.userId,
    authorEmail: contact.email,
    matchedInUsersJson: Boolean(
      contact.userId && profileById.has(contact.userId.toLowerCase()),
    ),
    projectKey: row.projectKey,
    envKey: effectiveEnvKey,
    envLabel: envLabelFromKey(effectiveEnvKey),
    promptPreview: previewText(promptBody),
    sourceCreatedIso: createdAt.toISOString(),
    lifecycleStatus: getTaskLifecycleStatusFromExtra(row.extra),
    llm: null,
    llmAnalyzedAtIso: null,
  };
}

export async function buildAiDetectionReport(
  prisma: PrismaClient,
  input: {
    projectFilter: ProjectFilter;
    envFilter: EnvFilter;
    windowDays?: number;
    userProfiles: UserLookupProfile[];
    llmOverrides?: Map<string, AiDetectionLlmResult> | null;
    llmOverrideAnalyzedAtIso?: string | null;
    newlyReviewedCount?: number;
  },
): Promise<AiDetectionReport> {
  const windowDays = input.windowDays ?? AI_DETECTION_WINDOW_DAYS;
  const { windowStart, windowEnd } = activityWindow(new Date(), windowDays);
  const profileById = buildUserProfileById(input.userProfiles);

  const { rows: scopedRows, truncated, scopeDiagnostics } = await loadScopedPromptRows(
    prisma,
    {
      projectFilter: input.projectFilter,
      envFilter: input.envFilter,
      windowStart,
      windowEnd,
    },
  );

  const baseRows = scopedRows.map((row) => buildTaskRow(row, profileById));
  const cachedByPromptId = loadAiDetectionResultsForPromptIds(
    baseRows.map((row) => row.promptId),
  );
  const llmOverrides = input.llmOverrides ?? null;
  const overrideAnalyzedAtIso =
    input.llmOverrideAnalyzedAtIso ?? new Date().toISOString();

  let llmCachedCount = 0;
  const rows = baseRows.map((row) => {
    const cached = cachedByPromptId.get(row.promptId);
    const override = llmOverrides?.get(row.promptId);
    if (override) {
      return {
        ...row,
        llm: override,
        llmAnalyzedAtIso: overrideAnalyzedAtIso,
      };
    }
    if (cached) {
      llmCachedCount += 1;
      return {
        ...row,
        llm: cached.llm,
        llmAnalyzedAtIso: cached.analyzedAtIso,
      };
    }
    return row;
  });

  const llmReviewed = rows.filter((row) => row.llm);
  const highRiskCount = llmReviewed.filter((row) => row.llm?.risk === "high").length;
  const mediumRiskCount = llmReviewed.filter((row) => row.llm?.risk === "medium").length;

  rows.sort((a, b) => {
    const scoreA = a.llm?.aiGeneratedScore ?? -1;
    const scoreB = b.llm?.aiGeneratedScore ?? -1;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return (b.sourceCreatedIso ?? "").localeCompare(a.sourceCreatedIso ?? "");
  });

  return {
    projectFilter: input.projectFilter,
    envFilter: input.envFilter,
    projectLabel: getProjectFilterShortLabel(input.projectFilter),
    envLabel:
      input.envFilter === "all"
        ? "All environments"
        : getEnvFilterShortLabel(input.envFilter),
    windowDays,
    windowStartIso: windowStart.toISOString(),
    windowEndIso: windowEnd.toISOString(),
    summary: {
      scopedTaskCount: rows.length,
      llmReviewedCount: llmReviewed.length,
      llmCachedCount,
      llmPendingCount: rows.length - llmReviewed.length,
      llmNewlyReviewedCount: input.newlyReviewedCount ?? 0,
      highRiskCount,
      mediumRiskCount,
      scopeDiagnostics,
    },
    resultsStoreUpdatedAtIso: loadAiDetectionResultsUpdatedAtIso(),
    rows,
    loadLimit: AI_DETECTION_LOAD_LIMIT,
    truncated,
  };
}

export async function loadAiDetectionPage(
  prisma: PrismaClient,
  searchParams: Record<string, string | string[] | undefined>,
  userProfiles: UserLookupProfile[],
): Promise<AiDetectionPageData> {
  const meta = await fetchPromptLibraryMeta(prisma);
  const enriched = enrichPromptScopeRows(meta);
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

  const envFilterOptions = buildEnvFilterOptionsFromRows(scopeRows, projectFilter);
  const requestedEnv = parseEnvFilter(searchParams);
  const envFilter =
    requestedEnv === "all" || envFilterInList(envFilterOptions, requestedEnv)
      ? requestedEnv
      : "all";

  const scopeReady = isConcreteProject(projectFilter);
  const runBlockedReason = scopeReady ? null : "Choose a project to load production tasks.";

  const report = scopeReady
    ? await buildAiDetectionReport(prisma, {
        projectFilter,
        envFilter,
        userProfiles,
      })
    : null;

  return {
    projectFilterOptions,
    envFilterOptions,
    requestedProject: projectFilter,
    requestedEnv: envFilter,
    scopeReady,
    runBlockedReason,
    report,
  };
}

const riskSchema = z.enum(["low", "medium", "high"]);

const llmTaskSchema = z.object({
  prompt_id: z.string(),
  risk: riskSchema,
  ai_generated: z.number().min(0).max(100),
  rationale: z.string().min(1).max(1200),
  evidence: z.array(z.string().max(400)).max(6).default([]),
});

const llmResponseSchema = z.object({
  tasks: z.array(llmTaskSchema).max(AI_DETECTION_LLM_TASK_LIMIT),
});

const LLM_SYSTEM_PROMPT =
  "You audit task prompts for risk that they were AI-generated before submission. " +
  "Be concise, evidence-first, and skeptical. " +
  "AI-generated prompts often exhibit overly polished tone, filler words like 'comprehensive', 'leverage', " +
  "'streamline', 'delve', 'utilize', 'ensure that', 'robust', 'seamlessly', formulaic structure, " +
  "excessive hedging, or unnaturally complete edge-case coverage. " +
  "A single strong tell can justify a moderate-to-high score.";

const LLM_RESPONSE_SHAPE = {
  tasks: [
    {
      prompt_id: "same id from input",
      risk: "low|medium|high",
      ai_generated: 0,
      rationale: "one or two sentences",
      evidence: ["short quote or pattern"],
    },
  ],
};

async function analyzeAiDetectionBatch(
  tasks: Array<{ promptId: string; promptBody: string }>,
  llmConfig: ResolvedLlmConfig,
): Promise<Map<string, AiDetectionLlmResult>> {
  const userPayload = tasks.map((task) => ({
    prompt_id: task.promptId,
    prompt: task.promptBody.slice(0, LLM_EXCERPT_CHARS),
  }));

  const completion = await chatCompletionCreateAudited(llmConfig, "ai-detection", {
    model: getChatModel(llmConfig),
    temperature: 0.15,
    max_tokens: 4000,
    messages: [
      { role: "system", content: LLM_SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          "Return compact valid JSON only:",
          JSON.stringify(LLM_RESPONSE_SHAPE),
          "The ai_generated score must be a number from 0-100.",
          "Tasks:",
          JSON.stringify(userPayload),
        ].join("\n\n"),
      },
    ],
    ...(supportsChatJsonObjectResponseFormat(llmConfig)
      ? { response_format: { type: "json_object" as const } }
      : {}),
  });

  const raw = getChatCompletionMessageText(completion.choices[0]?.message);
  if (!raw?.trim()) {
    throw new Error("Empty response from language model.");
  }

  const parsed = llmResponseSchema.parse(
    JSON.parse(extractOuterJsonObject(raw)) as unknown,
  );
  const out = new Map<string, AiDetectionLlmResult>();
  for (const task of parsed.tasks) {
    out.set(task.prompt_id, {
      risk: task.risk,
      aiGeneratedScore: task.ai_generated,
      rationale: task.rationale.trim(),
      evidence: task.evidence,
    });
  }
  return out;
}

export async function runAiDetectionLlm(
  prisma: PrismaClient,
  input: {
    projectFilter: ProjectFilter;
    envFilter: EnvFilter;
    userProfiles: UserLookupProfile[];
  },
): Promise<AiDetectionReport> {
  const base = await buildAiDetectionReport(prisma, {
    projectFilter: input.projectFilter,
    envFilter: input.envFilter,
    userProfiles: input.userProfiles,
  });

  if (base.rows.length === 0) {
    return base;
  }

  const toAnalyze = base.rows.filter((row) => !row.llm).slice(0, AI_DETECTION_LLM_TASK_LIMIT);
  if (toAnalyze.length === 0) {
    return base;
  }

  const llmConfig = await resolveLlmConfig(prisma);
  assertLlmConfigured(llmConfig);

  const llmByPromptId = new Map<string, AiDetectionLlmResult>();
  const promptBodies = await prisma.prompt.findMany({
    where: { id: { in: toAnalyze.map((row) => row.promptId) } },
    select: { id: true, body: true },
  });
  const bodyById = new Map(promptBodies.map((row) => [row.id, row.body]));

  for (let i = 0; i < toAnalyze.length; i += LLM_BATCH_SIZE) {
    const batch = toAnalyze.slice(i, i + LLM_BATCH_SIZE);
    try {
      const batchResults = await analyzeAiDetectionBatch(
        batch.map((row) => ({
          promptId: row.promptId,
          promptBody: bodyById.get(row.promptId) ?? row.promptPreview,
        })),
        llmConfig,
      );
      for (const [promptId, result] of batchResults) {
        llmByPromptId.set(promptId, result);
      }
    } catch (error) {
      if (batch.length === 1) throw error;
      for (const row of batch) {
        const single = await analyzeAiDetectionBatch(
          [
            {
              promptId: row.promptId,
              promptBody: bodyById.get(row.promptId) ?? row.promptPreview,
            },
          ],
          llmConfig,
        );
        for (const [promptId, result] of single) {
          llmByPromptId.set(promptId, result);
        }
      }
    }
  }

  if (llmByPromptId.size === 0) {
    return base;
  }

  const analyzedAtIso = new Date().toISOString();
  await saveAiDetectionResults(
    [...llmByPromptId.entries()].map(([promptId, llm]) => ({
      promptId,
      analyzedAtIso,
      llm,
    })),
  );

  return buildAiDetectionReport(prisma, {
    projectFilter: input.projectFilter,
    envFilter: input.envFilter,
    userProfiles: input.userProfiles,
    llmOverrides: llmByPromptId,
    llmOverrideAnalyzedAtIso: analyzedAtIso,
    newlyReviewedCount: llmByPromptId.size,
  });
}
