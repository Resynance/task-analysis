import type { PrismaClient } from "@/generated/prisma/client";
import type { PromptScore } from "@/generated/prisma/enums";
import {
  buildUserProfileById,
  formatAuthorContactLabel,
  resolveAuthorContact,
} from "@/lib/author-contact-resolve";
import { canonicalKeyFromPromptExtra } from "@/lib/explore/creator-from-extra";
import { parseFeedbackPromptQualityRating } from "@/lib/feedback-prompt-quality-rating";
import { getPassAtKFromExtra } from "@/lib/pass-at-k-from-extra";
import { getTaskLifecycleStatusFromExtra } from "@/lib/task-lifecycle";
import { envMatchesFilter, type EnvFilter } from "@/lib/task-environment";
import {
  projectFilterToDbKey,
  projectMatchesFilter,
  type ProjectFilter,
} from "@/lib/task-project";
import {
  TOP_PROMPTS_MAX_ENTRIES,
  TOP_PROMPTS_MAX_PASS_AT_K_SCORE,
  type TopPromptsReport,
  type TopPromptsReportEntry,
} from "@/lib/top-prompts-report-types";
import { encodeUserKeyForPath } from "@/lib/users-directory-keys";
import { loadUserLookupProfiles, type UserLookupProfile } from "@/lib/users-lookup";

export {
  TOP_PROMPTS_MAX_ENTRIES,
  TOP_PROMPTS_MAX_PASS_AT_K_SCORE,
  type TopPromptsReport,
  type TopPromptsReportDiagnostics,
  type TopPromptsReportEntry,
} from "@/lib/top-prompts-report-types";

export type TopPromptsCandidateSortInput = {
  sortAt: Date;
  passAtKScore: number | null;
  rubricExcellent: boolean;
  hasTop10Feedback: boolean;
};

export type TopPromptsEligibilityInput = {
  passAtKScore: number | null;
  rubricExcellent: boolean;
  hasTop10Feedback: boolean;
};

/** Report pass@k must be present and strictly below {@link TOP_PROMPTS_MAX_PASS_AT_K_SCORE}. */
export function isPassAtKWithinTopPromptsCap(passAtKScore: number | null): boolean {
  return passAtKScore != null && passAtKScore < TOP_PROMPTS_MAX_PASS_AT_K_SCORE;
}

/**
 * Production tasks qualify when they meet any path:
 * - pass@k (<50%) + Excellent rubric (QA Top 10% not required)
 * - Excellent rubric + QA Top 10%
 * - pass@k (<50%) + QA Top 10% (fill)
 * - pass@k (<50%) alone (fill)
 */
export function isTopPromptsEligible(input: TopPromptsEligibilityInput): boolean {
  const passAtKOk = isPassAtKWithinTopPromptsCap(input.passAtKScore);
  if (passAtKOk && input.rubricExcellent) return true;
  if (input.rubricExcellent && input.hasTop10Feedback) return true;
  if (passAtKOk && input.hasTop10Feedback) return true;
  if (passAtKOk) return true;
  return false;
}

/** Rank: pass@k (lower better) → Excellent rubric → QA Top 10% → recency. */
export function compareTopPromptsCandidates(
  a: TopPromptsCandidateSortInput,
  b: TopPromptsCandidateSortInput,
): number {
  const aHasPak = a.passAtKScore != null;
  const bHasPak = b.passAtKScore != null;
  if (aHasPak !== bHasPak) return aHasPak ? -1 : 1;
  if (aHasPak && bHasPak) {
    const byPak = a.passAtKScore! - b.passAtKScore!;
    if (byPak !== 0) return byPak;
  }

  if (a.rubricExcellent !== b.rubricExcellent) {
    return a.rubricExcellent ? -1 : 1;
  }

  if (a.hasTop10Feedback !== b.hasTop10Feedback) {
    return a.hasTop10Feedback ? -1 : 1;
  }

  return b.sortAt.getTime() - a.sortAt.getTime();
}

export function selectTopPromptsCandidates<T extends TopPromptsCandidateSortInput>(
  candidates: T[],
  limit: number,
): T[] {
  return [...candidates].sort(compareTopPromptsCandidates).slice(0, limit);
}

export { taskKeysForPrompt, resolveFeedbackForPrompt, promptHasTop10Feedback };

const STRONG_AI_SCORE: PromptScore = "EXCELLENT";

function normalizeTaskKey(value: string): string {
  return value.trim().toLowerCase();
}

function isProductionLifecycle(extra: unknown): boolean {
  const status = getTaskLifecycleStatusFromExtra(extra);
  return status != null && status.trim().toLowerCase() === "production";
}

function reviewerLabelFromFeedback(
  row: {
    createdByName: string | null;
    createdByEmail: string | null;
    createdById: string | null;
    extra: unknown;
  },
  profileById: Map<string, UserLookupProfile>,
): string {
  const userId = row.createdById?.trim() || null;
  const authorKey = userId ? `id:${userId.toLowerCase()}` : "unknown";
  const extraForResolve =
    row.extra && typeof row.extra === "object" && !Array.isArray(row.extra)
      ? {
          ...(row.extra as Record<string, unknown>),
          created_by: userId,
          created_by_name: row.createdByName,
          created_by_email: row.createdByEmail,
        }
      : {
          created_by: userId,
          created_by_name: row.createdByName,
          created_by_email: row.createdByEmail,
        };
  const contact = resolveAuthorContact(authorKey, extraForResolve, profileById);
  if (contact.label !== "Unknown author") return contact.label;
  return formatAuthorContactLabel({
    name: row.createdByName,
    email: row.createdByEmail,
    userId,
  });
}

function feedbackTaskKeys(row: {
  taskKey: string | null;
  taskId: string | null;
}): string[] {
  const keys: string[] = [];
  if (row.taskKey?.trim()) keys.push(normalizeTaskKey(row.taskKey));
  if (row.taskId?.trim()) keys.push(normalizeTaskKey(row.taskId));
  return [...new Set(keys)];
}

function taskKeysForPrompt(prompt: {
  sourceKey: string | null;
  sourceId: string | null;
}): string[] {
  const keys: string[] = [];
  if (prompt.sourceKey?.trim()) keys.push(normalizeTaskKey(prompt.sourceKey));
  if (prompt.sourceId?.trim()) keys.push(normalizeTaskKey(prompt.sourceId));
  return [...new Set(keys)];
}

function resolveFeedbackForPrompt<
  T extends FeedbackRowForTaskMatch,
>(prompt: { sourceKey: string | null; sourceId: string | null }, byTaskKey: Map<string, T>): T | null {
  for (const key of taskKeysForPrompt(prompt)) {
    const hit = byTaskKey.get(key);
    if (hit) return hit;
  }
  return null;
}

function promptHasTop10Feedback(
  prompt: { sourceKey: string | null; sourceId: string | null },
  top10ByTaskKey: Map<string, unknown>,
): boolean {
  return taskKeysForPrompt(prompt).some((key) => top10ByTaskKey.has(key));
}

type FeedbackRowForTaskMatch = {
  taskKey: string | null;
  taskId: string | null;
  sourceCreated: Date | null;
  createdAt: Date;
  extra: unknown;
};

function pickLatestFeedbackByTaskKey<T extends FeedbackRowForTaskMatch>(
  rows: T[],
  options?: { include?: (row: T) => boolean },
): Map<string, T> {
  const byKey = new Map<string, T>();
  for (const row of rows) {
    if (options?.include && !options.include(row)) continue;
    const at = row.sourceCreated ?? row.createdAt;
    for (const key of feedbackTaskKeys(row)) {
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, row);
        continue;
      }
      const existingAt = existing.sourceCreated ?? existing.createdAt;
      if (at > existingAt) byKey.set(key, row);
    }
  }
  return byKey;
}

function pickLatestTop10Feedback<T extends FeedbackRowForTaskMatch>(
  rows: T[],
): Map<string, T> {
  return pickLatestFeedbackByTaskKey(rows, {
    include: (row) => parseFeedbackPromptQualityRating(row.extra) === "top_10",
  });
}

function writerProfileHref(authorKey: string): string | null {
  if (authorKey === "unknown") return null;
  return `/users/${encodeUserKeyForPath(authorKey)}`;
}

export async function buildTopPromptsReport(
  prisma: PrismaClient,
  options: {
    projectFilter: ProjectFilter;
    envFilter: EnvFilter;
    projectLabel: string;
    envLabel: string;
  },
): Promise<TopPromptsReport> {
  const { projectFilter, envFilter, projectLabel, envLabel } = options;

  if (projectFilter === "all" || envFilter === "all") {
    return {
      projectFilter,
      envFilter,
      projectLabel,
      envLabel,
      entries: [],
      diagnostics: {
        productionInScopeCount: 0,
        productionExcellentCount: 0,
        top10FeedbackInScopeCount: 0,
        eligibleCount: 0,
        eligiblePassAtKAndExcellentCount: 0,
        matchedWithPassAtKCount: 0,
      },
    };
  }

  const projectKeyDb = projectFilterToDbKey(projectFilter);

  const [promptRows, feedbackRows, profiles] = await Promise.all([
    prisma.prompt.findMany({
      where: {
        ...(projectKeyDb ? { projectKey: projectKeyDb } : {}),
      },
      include: { guideline: { select: { name: true } } },
      orderBy: { analyzedAt: "desc" },
    }),
    prisma.feedback.findMany({
      where: {
        ...(projectKeyDb ? { projectKey: projectKeyDb } : {}),
      },
      orderBy: { createdAt: "desc" },
    }),
    loadUserLookupProfiles(),
  ]);

  const profileById = buildUserProfileById(profiles);

  const projectFeedback = feedbackRows.filter((f) =>
    projectMatchesFilter(f, projectFilter),
  );

  const productionInScope = promptRows.filter(
    (p) =>
      projectMatchesFilter(p, projectFilter) &&
      envMatchesFilter(p.envKey, envFilter) &&
      isProductionLifecycle(p.extra),
  );

  const productionExcellentCount = productionInScope.filter(
    (p) => p.score === STRONG_AI_SCORE,
  ).length;

  /**
   * Feedback CSV imports set `Feedback.envKey` to the file stem (e.g. `finance_long_horizon`),
   * not the task's evaluation environment (`quickbooks`, `harbor`, …). Scope Top 10% rows at
   * project level and match to prompts via `task_key` ↔ `sourceKey`.
   */
  /** Match reviewer on task_key / task_id across all imports (project slug on feedback rows can differ). */
  const latestFeedbackByTaskKey = pickLatestFeedbackByTaskKey(feedbackRows);
  const top10ByTaskKey = pickLatestTop10Feedback(projectFeedback);

  const promptKeysInEnv = new Set(
    promptRows
      .filter(
        (p) =>
          projectMatchesFilter(p, projectFilter) &&
          envMatchesFilter(p.envKey, envFilter) &&
          p.sourceKey?.trim(),
      )
      .map((p) => normalizeTaskKey(p.sourceKey!)),
  );

  let top10FeedbackInScopeCount = 0;
  for (const key of top10ByTaskKey.keys()) {
    if (promptKeysInEnv.has(key)) top10FeedbackInScopeCount += 1;
  }

  type Candidate = {
    prompt: (typeof productionInScope)[number];
    feedback: (typeof projectFeedback)[number] | null;
    sortAt: Date;
    passAtKScore: number | null;
    rubricExcellent: boolean;
    hasTop10Feedback: boolean;
  };

  const candidates: Candidate[] = [];

  for (const prompt of productionInScope) {
    const sourceKey = prompt.sourceKey?.trim();
    if (!sourceKey) continue;

    const passAtKScore = getPassAtKFromExtra(prompt.extra).passAtKScore;
    const rubricExcellent = prompt.score === STRONG_AI_SCORE;
    const hasTop10Feedback = promptHasTop10Feedback(prompt, top10ByTaskKey);
    const feedback = resolveFeedbackForPrompt(prompt, latestFeedbackByTaskKey);

    if (!isTopPromptsEligible({ passAtKScore, rubricExcellent, hasTop10Feedback })) {
      continue;
    }

    const sortAt =
      prompt.analyzedAt ??
      feedback?.sourceCreated ??
      feedback?.createdAt ??
      prompt.createdAt;

    candidates.push({
      prompt,
      feedback,
      sortAt,
      passAtKScore,
      rubricExcellent,
      hasTop10Feedback,
    });
  }

  const selected = selectTopPromptsCandidates(candidates, TOP_PROMPTS_MAX_ENTRIES);

  const entries: TopPromptsReportEntry[] = selected.map(
    ({ prompt, feedback, passAtKScore, hasTop10Feedback }, idx) => {
      const authorKey = canonicalKeyFromPromptExtra(prompt.extra);
      const writer = resolveAuthorContact(authorKey, prompt.extra, profileById);

      return {
        rank: idx + 1,
        promptId: prompt.id,
        taskKey: prompt.sourceKey,
        writerLabel: writer.label,
        writerProfileHref: writerProfileHref(writer.authorKey),
        reviewerLabel: feedback
          ? reviewerLabelFromFeedback(feedback, profileById)
          : null,
        aiScore: prompt.score,
        aiRationale: prompt.rationale?.trim() || null,
        analyzedAt: prompt.analyzedAt?.toISOString() ?? null,
        qaRating: feedback
          ? parseFeedbackPromptQualityRating(feedback.extra)
          : null,
        promptBody: prompt.body,
        guidelineName: prompt.guideline.name,
        feedbackBody: feedback?.body.trim() || null,
        passAtKScore,
      };
    },
  );

  const matchedWithPassAtKCount = candidates.filter((c) => c.passAtKScore != null).length;
  const eligiblePassAtKAndExcellentCount = candidates.filter(
    (c) => c.passAtKScore != null && c.rubricExcellent,
  ).length;

  return {
    projectFilter,
    envFilter,
    projectLabel,
    envLabel,
    entries,
    diagnostics: {
      productionInScopeCount: productionInScope.length,
      productionExcellentCount,
      top10FeedbackInScopeCount,
      eligibleCount: candidates.length,
      eligiblePassAtKAndExcellentCount,
      matchedWithPassAtKCount,
    },
  };
}
