import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { loadOffboardingAuthenticityPdfReport } from "@/lib/offboarding-review-authenticity-pdf";
import { buildOffboardingSimilarityReportHtml } from "@/lib/offboarding-review-similarity-pdf";
import { loadOffboardingSimilarityPdfReport } from "@/lib/offboarding-review-similarity-pdf-store";
import { buildOffboardingTemplatingReportHtml } from "@/lib/offboarding-review-templating-pdf";
import { loadOffboardingTemplatingPdfReport } from "@/lib/offboarding-review-templating-pdf-store";
import { buildOffboardingRecentTasksReportHtml } from "@/lib/offboarding-recent-tasks-pdf";
import { loadOffboardingRecentTasksFeedbackAnalysis } from "@/lib/offboarding-recent-tasks-feedback-analysis-store";
import { fetchOffboardingUserRecentTasks } from "@/lib/offboarding-review-recent-tasks";
import { buildOffboardingUserTasksReportHtml } from "@/lib/offboarding-user-tasks-pdf";
import { loadOffboardingUserTasksPdfInput } from "@/lib/offboarding-user-tasks-pdf-data";
import { OFFBOARDING_COMBINED_REPORT_MAX_TASKS } from "@/lib/offboarding-review-shared";
import {
  renderOffboardingAuthenticityReportHtml,
} from "@/lib/offboarding-review-authenticity-pdf-render";

export type OffboardingReportKind =
  | "authenticity"
  | "similarity"
  | "templating"
  | "tasks"
  | "recent_tasks";

export type OffboardingReportEntry = {
  kind: OffboardingReportKind;
  filename: string;
  html: string;
};

export type OffboardingUserReportsInput = {
  userId: string;
  email: string | null;
  displayName?: string | null;
  /** Fleet session cookie — loads prompt text for tasks not in the local library. */
  cookie?: string | null;
};

function resolveDisplayName(
  input: OffboardingUserReportsInput,
  fallback: string | null | undefined,
): string | null {
  return input.displayName?.trim() || fallback?.trim() || input.email?.trim() || null;
}

export function collectCachedAnalysisReportEntries(
  input: OffboardingUserReportsInput,
): OffboardingReportEntry[] {
  const lookup = { userId: input.userId, email: input.email };
  const entries: OffboardingReportEntry[] = [];

  const authenticity = loadOffboardingAuthenticityPdfReport(lookup);
  if (authenticity) {
    try {
      entries.push({
        kind: "authenticity",
        filename: "authenticity-report.html",
        html: renderOffboardingAuthenticityReportHtml(authenticity),
      });
    } catch {
      /* Skip corrupt authenticity cache */
    }
  }

  const similarity = loadOffboardingSimilarityPdfReport(lookup);
  if (similarity) {
    entries.push({
      kind: "similarity",
      filename: "similarity-report.html",
      html: buildOffboardingSimilarityReportHtml({
        ...similarity,
        displayName:
          resolveDisplayName(input, similarity.displayName) ?? similarity.displayName,
      }),
    });
  }

  const templating = loadOffboardingTemplatingPdfReport(lookup);
  if (templating) {
    entries.push({
      kind: "templating",
      filename: "templating-report.html",
      html: buildOffboardingTemplatingReportHtml({
        ...templating,
        displayName:
          resolveDisplayName(input, templating.displayName) ?? templating.displayName,
      }),
    });
  }

  return entries;
}

async function collectRecentTasksReportEntry(
  input: OffboardingUserReportsInput,
): Promise<OffboardingReportEntry | null> {
  const cookie = input.cookie?.trim();
  if (!cookie) return null;

  try {
    const result = await fetchOffboardingUserRecentTasks({
      cookie,
      userId: input.userId,
      displayName: input.displayName,
      email: input.email,
    });
    if (result.tasks.length === 0) return null;

    const displayName =
      resolveDisplayName(input, result.displayName) ?? input.userId;

    const feedbackAnalysis = loadOffboardingRecentTasksFeedbackAnalysis({
      userId: input.userId,
      email: input.email,
    });

    return {
      kind: "recent_tasks",
      filename: "recent-tasks.html",
      html: buildOffboardingRecentTasksReportHtml({
        generatedAtIso: result.fetchedAtIso,
        user: {
          userId: input.userId,
          displayName,
          email: input.email,
        },
        tasks: result.tasks,
        feedbackAnalysis,
      }),
    };
  } catch {
    return null;
  }
}

async function collectTasksReportEntry(
  prisma: PrismaClient,
  input: OffboardingUserReportsInput,
): Promise<OffboardingReportEntry | null> {
  const tasksInput = await loadOffboardingUserTasksPdfInput(prisma, {
    userId: input.userId,
    email: input.email,
    displayName: input.displayName,
    cookie: input.cookie ?? null,
  });
  if (tasksInput.tasks.length === 0) return null;

  const totalTaskCount = tasksInput.tasks.length;
  const limitedTasks = tasksInput.tasks.slice(0, OFFBOARDING_COMBINED_REPORT_MAX_TASKS);

  return {
    kind: "tasks",
    filename: "tasks.html",
    html: buildOffboardingUserTasksReportHtml({
      ...tasksInput,
      tasks: limitedTasks,
      totalTaskCount,
    }),
  };
}

export async function collectOffboardingReportEntries(
  prisma: PrismaClient,
  input: OffboardingUserReportsInput,
): Promise<OffboardingReportEntry[]> {
  const entries = collectCachedAnalysisReportEntries(input);

  const recentTasks = await collectRecentTasksReportEntry(input);
  if (recentTasks) {
    entries.push(recentTasks);
  }

  const tasks = await collectTasksReportEntry(prisma, input);
  if (tasks) {
    entries.push(tasks);
  }

  return entries;
}
