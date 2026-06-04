import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";
import type { FleetTaskFeedbackItem } from "@/lib/fleet-recent-task-timeline";
import {
  fetchEvalTasksWithHistoryByIds,
  type FleetRecentTaskSummary,
} from "@/lib/fleet-user-recent-tasks";
import {
  fetchUserProvidedQaFeedbackPage,
  type FleetUserProvidedQaFeedbackRow,
} from "@/lib/fleet-user-provided-feedback";
import {
  QA_FEEDBACK_CONFLICTS_LIMIT,
  QA_FEEDBACK_CONFLICTS_MAX_SCAN_PAGES,
  QA_FEEDBACK_CONFLICTS_SCAN_PAGE_SIZE,
  type QaFeedbackConflictCase,
  type QaFeedbackConflictLaterEntry,
  type QaFeedbackConflictsFetchResult,
} from "@/lib/offboarding-qa-feedback-conflicts-types";
import { loadUserDisplayNames } from "@/lib/users-lookup";

function parseTimestamp(iso: string | null | undefined): number {
  if (!iso) return 0;
  const value = Date.parse(iso);
  return Number.isFinite(value) ? value : 0;
}

function reviewerDisplayName(
  createdBy: string | null,
  displayNames: Map<string, string>,
): string | null {
  if (!createdBy?.trim()) return null;
  return displayNames.get(createdBy.trim().toLowerCase()) ?? createdBy.trim();
}

function toLaterEntry(
  item: FleetTaskFeedbackItem,
  displayNames: Map<string, string>,
): QaFeedbackConflictLaterEntry {
  return {
    feedbackId: item.id,
    createdAt: item.createdAt,
    createdBy: item.createdBy,
    reviewerDisplayName: reviewerDisplayName(item.createdBy, displayNames),
    isPositive: item.isPositive,
    isAdmin: item.isAdmin,
    isSystem: item.isSystem,
    feedbackContent: item.feedbackContent,
    rejectionReasonLabel: item.rejectionReasonLabel,
    promptQualityRating: item.promptQualityRating,
  };
}

function feedbackItemsFromTimeline(
  task: FleetRecentTaskSummary,
): FleetTaskFeedbackItem[] {
  return task.timeline.filter(
    (entry): entry is FleetTaskFeedbackItem => entry.kind === "feedback",
  );
}

/** Prompt version the subject reviewer would have seen when leaving feedback. */
export function taskPromptForSubjectFeedback(
  task: FleetRecentTaskSummary,
  subjectFeedbackId: number,
): string | null {
  let lastPrompt: string | null = null;
  for (const entry of task.timeline) {
    if (entry.kind === "version") {
      if (entry.prompt?.trim()) lastPrompt = entry.prompt.trim();
      continue;
    }
    if (entry.id === subjectFeedbackId) {
      return lastPrompt;
    }
  }

  for (let index = task.timeline.length - 1; index >= 0; index -= 1) {
    const entry = task.timeline[index]!;
    if (entry.kind === "version" && entry.prompt?.trim()) {
      return entry.prompt.trim();
    }
  }
  return null;
}

export function qaFeedbackHasLaterFromOtherReviewer(input: {
  reviewerUserId: string;
  subjectFeedbackId: number;
  subjectCreatedAt: string | null;
  task: FleetRecentTaskSummary;
}): boolean {
  const reviewerId = input.reviewerUserId.trim().toLowerCase();
  const subjectTs = parseTimestamp(input.subjectCreatedAt);
  const allFeedback = feedbackItemsFromTimeline(input.task);

  return allFeedback.some((item) => {
    if (item.id === input.subjectFeedbackId) return false;
    const authorId = item.createdBy?.trim().toLowerCase();
    if (authorId === reviewerId) return false;
    if (item.isSystem) return false;
    return parseTimestamp(item.createdAt) > subjectTs;
  });
}

export function buildQaFeedbackConflictCases(input: {
  reviewerUserId: string;
  providedRows: FleetUserProvidedQaFeedbackRow[];
  tasksById: Map<string, FleetRecentTaskSummary>;
  displayNames?: Map<string, string>;
}): QaFeedbackConflictCase[] {
  const reviewerId = input.reviewerUserId.trim().toLowerCase();
  const displayNames = input.displayNames ?? loadUserDisplayNames();
  const cases: QaFeedbackConflictCase[] = [];

  for (const row of input.providedRows) {
    const taskId = row.evalTaskId?.trim();
    if (!taskId) continue;

    const task = input.tasksById.get(taskId.toLowerCase());
    if (!task) continue;

    const allFeedback = feedbackItemsFromTimeline(task);
    const subject = allFeedback.find((item) => item.id === row.id);
    if (!subject) continue;

    const subjectTs = parseTimestamp(subject.createdAt);
    const laterFeedback = allFeedback
      .filter((item) => {
        if (item.id === subject.id) return false;
        const authorId = item.createdBy?.trim().toLowerCase();
        if (authorId === reviewerId) return false;
        if (item.isSystem) return false;
        return parseTimestamp(item.createdAt) > subjectTs;
      })
      .map((item) => toLaterEntry(item, displayNames));

    if (laterFeedback.length === 0) continue;

    cases.push({
      taskId: task.id,
      taskKey: task.key ?? task.id.slice(0, 8),
      taskLifecycleStatus: task.taskLifecycleStatus,
      projectName: task.projectName,
      subjectFeedbackId: subject.id,
      subjectCreatedAt: subject.createdAt,
      subjectIsPositive: subject.isPositive,
      subjectFeedbackContent: subject.feedbackContent,
      subjectRejectionReasonLabel: subject.rejectionReasonLabel,
      subjectPromptQualityRating: subject.promptQualityRating,
      laterFeedback,
      hasLaterFeedback: true,
      timeline: task.timeline,
    });
  }

  return cases;
}

export function selectRecentQaFeedbackConflictCases(
  cases: QaFeedbackConflictCase[],
  limit = QA_FEEDBACK_CONFLICTS_LIMIT,
): QaFeedbackConflictCase[] {
  return [...cases]
    .sort(
      (a, b) =>
        parseTimestamp(b.subjectCreatedAt) - parseTimestamp(a.subjectCreatedAt),
    )
    .slice(0, limit);
}

export async function fetchQaProvidedFeedbackConflictData(
  opts: FleetSupabaseClientOptions,
  input: {
    userId: string;
    displayName?: string | null;
    email?: string | null;
    teamId?: string | null;
    fleetExpertUrl: string;
    limit?: number;
  },
): Promise<QaFeedbackConflictsFetchResult> {
  const limit = input.limit ?? QA_FEEDBACK_CONFLICTS_LIMIT;
  const seenTaskIds = new Set<string>();
  const conflictCandidates: QaFeedbackConflictCase[] = [];
  let offset = 0;

  for (
    let pageIndex = 0;
    pageIndex < QA_FEEDBACK_CONFLICTS_MAX_SCAN_PAGES &&
    conflictCandidates.length < limit;
    pageIndex++
  ) {
    const page = await fetchUserProvidedQaFeedbackPage(opts, input.userId, {
      limit: QA_FEEDBACK_CONFLICTS_SCAN_PAGE_SIZE,
      offset,
      excludeSystem: true,
    });
    if (page.length === 0) break;

    const newRows: FleetUserProvidedQaFeedbackRow[] = [];
    for (const row of page) {
      const taskId = row.evalTaskId?.trim().toLowerCase();
      if (!taskId || seenTaskIds.has(taskId)) continue;
      seenTaskIds.add(taskId);
      newRows.push(row);
    }

    if (newRows.length > 0) {
      const taskIds = newRows
        .map((row) => row.evalTaskId?.trim())
        .filter((id): id is string => Boolean(id));
      const tasks = await fetchEvalTasksWithHistoryByIds(opts, taskIds);
      const tasksById = new Map(
        tasks.map((task) => [task.id.toLowerCase(), task] as const),
      );
      const pageCases = buildQaFeedbackConflictCases({
        reviewerUserId: input.userId,
        providedRows: newRows,
        tasksById,
      });
      conflictCandidates.push(...pageCases);
    }

    offset += QA_FEEDBACK_CONFLICTS_SCAN_PAGE_SIZE;
    if (page.length < QA_FEEDBACK_CONFLICTS_SCAN_PAGE_SIZE) break;
  }

  const cases = selectRecentQaFeedbackConflictCases(conflictCandidates, limit);
  const casesWithLaterFeedback = cases.length;

  return {
    userId: input.userId,
    displayName: input.displayName ?? null,
    email: input.email ?? null,
    fetchedAtIso: new Date().toISOString(),
    teamId: input.teamId ?? null,
    fleetExpertUrl: input.fleetExpertUrl,
    caseCount: cases.length,
    casesWithLaterFeedback,
    cases,
  };
}
