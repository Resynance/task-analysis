import type { PrismaClient } from "@/generated/prisma/client";
import type { PromptScore } from "@/generated/prisma/enums";
import { formatAuthorContactLabel } from "@/lib/author-contact-resolve";
import { getFeedbackQaOutcome } from "@/lib/feedback-qa-outcome";
import { parseFeedbackPromptQualityRating } from "@/lib/feedback-prompt-quality-rating";
import { loadNewUsersCohortSlice } from "@/lib/new-users-report";
import {
  daysSinceJoin,
  type NewUsersReportBuildOptions,
} from "@/lib/new-users-report-types";
import type {
  NewUsersFeedbackAggregate,
  NewUsersFeedbackItem,
  NewUsersFeedbackReport,
  NewUsersFeedbackWriterRow,
} from "@/lib/new-users-feedback-report-types";
import type { RecentOnboardPromptSummary, RecentOnboardSummary } from "@/lib/recent-onboards-analysis";
import { buildNewUsersFeedbackReviewerStats } from "@/lib/new-users-feedback-reviewer-stats";
import { compareByLastName } from "@/lib/person-name-sort";

export type {
  NewUsersFeedbackAggregate,
  NewUsersFeedbackItem,
  NewUsersFeedbackReport,
  NewUsersFeedbackWriterRow,
} from "@/lib/new-users-feedback-report-types";

function normalizeTaskKey(value: string): string {
  return value.trim().toLowerCase();
}

function taskKeysForPrompt(prompt: RecentOnboardPromptSummary): string[] {
  const keys: string[] = [];
  if (prompt.sourceKey?.trim()) keys.push(normalizeTaskKey(prompt.sourceKey));
  if (prompt.sourceId?.trim()) keys.push(normalizeTaskKey(prompt.sourceId));
  return [...new Set(keys)];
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

function getRejectionReasonLabel(extra: unknown): string | null {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return null;
  const raw = (extra as Record<string, unknown>).rejection_reason_label;
  return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
}

type PromptTaskLink = {
  promptId: string;
  writerEmail: string;
  writerName: string;
  writerUserKey: string | null;
  writerEncodedUserKey: string | null;
  writerDaysSinceJoin: number | null;
  projectKey: string;
  envKey: string | null;
  lifecycleStatus: string | null;
  promptScore: PromptScore | null;
  sourceKey: string | null;
};

function buildPromptTaskIndex(
  summaries: RecentOnboardSummary[],
  now: Date,
): Map<string, PromptTaskLink> {
  const index = new Map<string, PromptTaskLink>();
  for (const summary of summaries) {
    const writerName = summary.displayName ?? summary.email;
    const writerDaysSinceJoin = daysSinceJoin(summary.dateJoinedIso, now);
    for (const prompt of summary.prompts) {
      const link: PromptTaskLink = {
        promptId: prompt.id,
        writerEmail: summary.email,
        writerName,
        writerUserKey: summary.userKey,
        writerEncodedUserKey: summary.encodedUserKey,
        writerDaysSinceJoin,
        projectKey: prompt.projectKey,
        envKey: prompt.envKey,
        lifecycleStatus: prompt.lifecycleStatus,
        promptScore: prompt.score,
        sourceKey: prompt.sourceKey,
      };
      for (const key of taskKeysForPrompt(prompt)) {
        index.set(key, link);
      }
    }
  }
  return index;
}

function reviewerLabel(row: {
  createdByName: string | null;
  createdByEmail: string | null;
  createdById: string | null;
}): string {
  return formatAuthorContactLabel({
    name: row.createdByName,
    email: row.createdByEmail,
    userId: row.createdById,
  });
}

function aggregateFeedbackItems(items: NewUsersFeedbackItem[]): NewUsersFeedbackAggregate {
  let approved = 0;
  let rejected = 0;
  let unknown = 0;
  let top10 = 0;
  let bottom10 = 0;
  const lifecycleCounts = new Map<string, number>();
  const writers = new Set<string>();
  const tasks = new Set<string>();

  for (const item of items) {
    writers.add(item.writerEmail.toLowerCase());
    if (item.taskKey) tasks.add(item.taskKey.toLowerCase());
    if (item.qaOutcome === "approved") approved += 1;
    else if (item.qaOutcome === "rejected") rejected += 1;
    else unknown += 1;
    if (item.promptQualityRating === "top_10") top10 += 1;
    if (item.promptQualityRating === "bottom_10") bottom10 += 1;
    const lifecycle = item.lifecycleStatus?.trim() || "unassigned";
    lifecycleCounts.set(lifecycle, (lifecycleCounts.get(lifecycle) ?? 0) + 1);
  }

  return {
    totalFeedback: items.length,
    approved,
    rejected,
    unknown,
    top10,
    bottom10,
    writersWithFeedback: writers.size,
    tasksWithFeedback: tasks.size,
    byLifecycle: [...lifecycleCounts.entries()]
      .map(([key, count]) => ({ key, count }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)),
  };
}

function summaryToWriterRow(
  summary: RecentOnboardSummary,
  now: Date,
  feedbackByEmail: Map<string, { feedbackCount: number; taskKeys: Set<string> }>,
): NewUsersFeedbackWriterRow {
  const stats = feedbackByEmail.get(summary.email.toLowerCase());
  return {
    userId: summary.userId,
    email: summary.email,
    displayName: summary.displayName ?? summary.email,
    dateJoinedLabel: summary.dateJoinedLabel,
    dateJoinedIso: summary.dateJoinedIso,
    daysSinceJoin: daysSinceJoin(summary.dateJoinedIso, now),
    userKey: summary.userKey,
    encodedUserKey: summary.encodedUserKey,
    tasksAllStatuses: summary.prompts.length,
    feedbackReceivedCount: stats?.feedbackCount ?? 0,
    tasksWithFeedbackCount: stats?.taskKeys.size ?? 0,
  };
}

function sortUsersByLastName(users: NewUsersFeedbackWriterRow[]): NewUsersFeedbackWriterRow[] {
  return [...users].sort((a, b) =>
    compareByLastName(
      { displayName: a.displayName, email: a.email },
      { displayName: b.displayName, email: b.email },
    ),
  );
}

/**
 * QA feedback on tasks written by writers in the new-users cohort (any lifecycle).
 * Feedback is matched via `task_key` / `task_id` → prompt `sourceKey` / `sourceId`.
 */
export async function buildNewUsersFeedbackReport(
  prisma: PrismaClient,
  options: NewUsersReportBuildOptions = {},
): Promise<NewUsersFeedbackReport> {
  const slice = await loadNewUsersCohortSlice(prisma, options);
  const {
    filteredSummaries,
    now,
    projectFilter,
    projectOptions,
    ...meta
  } = slice;
  const promptIndex = buildPromptTaskIndex(filteredSummaries, now);

  const feedbackRows = await prisma.feedback.findMany({
    orderBy: [{ sourceCreated: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      body: true,
      taskKey: true,
      taskId: true,
      extra: true,
      createdAt: true,
      sourceCreated: true,
      createdById: true,
      createdByName: true,
      createdByEmail: true,
    },
  });

  const items: NewUsersFeedbackItem[] = [];
  for (const row of feedbackRows) {
    let link: PromptTaskLink | undefined;
    let matchedKey: string | null = null;
    for (const key of feedbackTaskKeys(row)) {
      const candidate = promptIndex.get(key);
      if (candidate) {
        link = candidate;
        matchedKey = row.taskKey ?? row.taskId ?? key;
        break;
      }
    }
    if (!link) continue;

    const qaOutcome = getFeedbackQaOutcome(row.extra);
    items.push({
      id: row.id,
      feedbackBody: row.body,
      createdAtIso: row.createdAt.toISOString(),
      sourceCreatedAtIso: row.sourceCreated?.toISOString() ?? null,
      writerEmail: link.writerEmail,
      writerName: link.writerName,
      writerUserKey: link.writerUserKey,
      writerEncodedUserKey: link.writerEncodedUserKey,
      writerDaysSinceJoin: link.writerDaysSinceJoin,
      reviewerLabel: reviewerLabel(row),
      taskKey: matchedKey,
      promptId: link.promptId,
      projectKey: link.projectKey,
      envKey: link.envKey,
      lifecycleStatus: link.lifecycleStatus,
      promptScore: link.promptScore,
      qaOutcome,
      rejectionReasonLabel: getRejectionReasonLabel(row.extra),
      promptQualityRating: parseFeedbackPromptQualityRating(row.extra),
    });
  }

  items.sort((a, b) => {
    const at = Date.parse(a.sourceCreatedAtIso ?? a.createdAtIso);
    const bt = Date.parse(b.sourceCreatedAtIso ?? b.createdAtIso);
    return bt - at || a.writerEmail.localeCompare(b.writerEmail);
  });

  const feedbackByEmail = new Map<string, { feedbackCount: number; taskKeys: Set<string> }>();
  for (const item of items) {
    const email = item.writerEmail.toLowerCase();
    let stats = feedbackByEmail.get(email);
    if (!stats) {
      stats = { feedbackCount: 0, taskKeys: new Set() };
      feedbackByEmail.set(email, stats);
    }
    stats.feedbackCount += 1;
    if (item.taskKey) stats.taskKeys.add(item.taskKey.toLowerCase());
  }

  const users = sortUsersByLastName(
    filteredSummaries.map((summary) =>
      summaryToWriterRow(summary, now, feedbackByEmail),
    ),
  );

  return {
    ...meta,
    projectFilter,
    projectOptions,
    users,
    items,
    aggregate: aggregateFeedbackItems(items),
    reviewerStats: buildNewUsersFeedbackReviewerStats(items),
  };
}
