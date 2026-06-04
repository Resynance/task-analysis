import type { PrismaClient } from "@/generated/prisma/client";
import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import {
  qaFeedbackHasLaterFromOtherReviewer,
  taskPromptForSubjectFeedback,
} from "@/lib/offboarding-qa-feedback-conflicts-data";
import {
  fetchAndSaveOffboardingUserFleetFeedback,
  loadOffboardingFleetFeedbackFile,
} from "@/lib/offboarding-review-fleet-feedback";
import type { FleetUserProvidedQaFeedbackWithIngest } from "@/lib/offboarding-fleet-feedback-ingest";
import type { OffboardingQaProvidedFeedbackPdfInput } from "@/lib/offboarding-qa-provided-feedback-pdf";
import type { OffboardingQaProvidedFeedbackPdfRow } from "@/lib/offboarding-qa-provided-feedback-pdf";
import { fetchEvalTasksWithHistoryByIds } from "@/lib/fleet-user-recent-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";

function formatProjectLabel(
  projectName: string | null,
  projectKey: string | null,
): string | null {
  const name = projectName?.trim() || null;
  const key = projectKey?.trim() || null;
  if (name && key && name.toLowerCase() !== key.toLowerCase()) {
    return `${name} (${key})`;
  }
  return name ?? key;
}

function rowFromFleetFeedback(
  row: FleetUserProvidedQaFeedbackWithIngest,
): OffboardingQaProvidedFeedbackPdfRow | null {
  const feedbackContent = row.feedbackContent?.trim();
  if (!feedbackContent) return null;

  return {
    id: row.id,
    createdAtIso: row.createdAt,
    feedbackContent,
    isPositive: row.isPositive,
    promptQualityRating: row.promptQualityRating,
    rejectionReasonLabel: row.rejectionReasonLabel,
    evalTaskId: row.evalTaskId,
    taskKey: row.taskKey,
    taskLifecycleStatus: row.taskLifecycleStatus,
    projectLabel: formatProjectLabel(row.projectName, row.projectKey),
    taskScenarioId: row.taskScenarioId,
    scenarioTitle: row.scenarioTitle,
    userStory: row.userStory,
    taskPrompt: null,
    hasLaterFeedbackFromOthers: null,
    ingestStatus: row.ingestStatus,
  };
}

function sortRows(
  rows: OffboardingQaProvidedFeedbackPdfRow[],
): OffboardingQaProvidedFeedbackPdfRow[] {
  return [...rows].sort((a, b) => {
    const aT = a.createdAtIso ? Date.parse(a.createdAtIso) : 0;
    const bT = b.createdAtIso ? Date.parse(b.createdAtIso) : 0;
    return bT - aT;
  });
}

function offboardingFleetClientOptions(cookie: string): FleetSupabaseClientOptions {
  const apiConfig = loadOffboardingFleetApiConfig();
  return {
    config: toFleetSupabaseConfig(apiConfig),
    accessToken: resolveFleetAccessToken({
      cookie,
      supabaseRef: apiConfig.supabaseRef,
      cookieOnly: true,
    }),
  };
}

async function loadLocalPromptsByTaskId(
  prisma: PrismaClient,
  taskIds: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(taskIds.map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) return new Map();

  const prompts = await prisma.prompt.findMany({
    where: { sourceId: { in: unique } },
    select: { sourceId: true, body: true },
  });

  const byTaskId = new Map<string, string>();
  for (const prompt of prompts) {
    const sourceId = prompt.sourceId?.trim();
    const body = prompt.body?.trim();
    if (!sourceId || !body) continue;
    byTaskId.set(sourceId.toLowerCase(), body);
  }
  return byTaskId;
}

async function enrichQaProvidedFeedbackRows(
  prisma: PrismaClient,
  input: {
    reviewerUserId: string;
    rows: OffboardingQaProvidedFeedbackPdfRow[];
    cookie: string;
  },
): Promise<OffboardingQaProvidedFeedbackPdfRow[]> {
  const taskIds = [
    ...new Set(
      input.rows
        .map((row) => row.evalTaskId?.trim())
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  if (taskIds.length === 0) return input.rows;

  const localPrompts = await loadLocalPromptsByTaskId(prisma, taskIds);
  let tasksById = new Map<string, Awaited<ReturnType<typeof fetchEvalTasksWithHistoryByIds>>[number]>();

  if (input.cookie) {
    try {
      const tasks = await fetchEvalTasksWithHistoryByIds(
        offboardingFleetClientOptions(input.cookie),
        taskIds,
      );
      tasksById = new Map(tasks.map((task) => [task.id.toLowerCase(), task]));
    } catch {
      /* Fall back to local prompts only when Fleet task history is unavailable. */
    }
  }

  return input.rows.map((row) => {
    const taskId = row.evalTaskId?.trim().toLowerCase();
    const task = taskId ? tasksById.get(taskId) : undefined;

    const taskPrompt =
      (task ? taskPromptForSubjectFeedback(task, row.id) : null) ??
      (taskId ? localPrompts.get(taskId) ?? null : null);

    const hasLaterFeedbackFromOthers =
      task != null
        ? qaFeedbackHasLaterFromOtherReviewer({
            reviewerUserId: input.reviewerUserId,
            subjectFeedbackId: row.id,
            subjectCreatedAt: row.createdAtIso,
            task,
          })
        : null;

    return {
      ...row,
      taskPrompt,
      hasLaterFeedbackFromOthers,
    };
  });
}

export async function loadOffboardingQaProvidedFeedbackPdfInput(
  prisma: PrismaClient,
  input: {
    userId: string;
    displayName?: string | null;
    email?: string | null;
    /** When set, refreshes from Fleet before building the report. */
    cookie?: string | null;
  },
): Promise<OffboardingQaProvidedFeedbackPdfInput> {
  const userId = input.userId.trim();
  const displayName = input.displayName?.trim() || userId;
  const email = input.email?.trim().toLowerCase() ?? null;
  const cookie = input.cookie?.trim() ?? "";

  let fleetFile = loadOffboardingFleetFeedbackFile(userId);
  if (cookie) {
    try {
      const refreshed = await fetchAndSaveOffboardingUserFleetFeedback(prisma, {
        cookie,
        userId,
        displayName,
        email,
      });
      fleetFile = refreshed.payload;
    } catch {
      if (!fleetFile) throw new Error("Failed to load QA feedback from Fleet.");
    }
  }

  if (!fleetFile?.feedback.length) {
    throw new Error(
      "No QA feedback found for this user. Run Get My Feedback first, or provide a Fleet session cookie to fetch live data.",
    );
  }

  const rows = sortRows(
    fleetFile.feedback
      .map(rowFromFleetFeedback)
      .filter((row): row is OffboardingQaProvidedFeedbackPdfRow => row !== null),
  );

  if (rows.length === 0) {
    throw new Error("QA feedback rows were found but none had feedback text to export.");
  }

  const enrichedRows = await enrichQaProvidedFeedbackRows(prisma, {
    reviewerUserId: userId,
    rows,
    cookie,
  });

  return {
    generatedAtIso: new Date().toISOString(),
    fetchedAtIso: fleetFile.fetchedAtIso,
    user: { userId, displayName, email },
    summary: {
      feedbackCount: fleetFile.feedbackCount,
      approvedCount: fleetFile.approvedCount,
      rejectedCount: fleetFile.rejectedCount,
      ingestedCount: fleetFile.ingestedCount,
      missingCount: fleetFile.missingCount,
    },
    feedback: enrichedRows,
  };
}
