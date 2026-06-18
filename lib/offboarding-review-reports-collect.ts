import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  resolveOffboardingAuthenticityPdfReportForExport,
  resolveOffboardingPangramWriterAuthenticityPdfReportForExport,
} from "@/lib/offboarding-review-authenticity-pdf-export";
import { buildOffboardingSimilarityReportHtml } from "@/lib/offboarding-review-similarity-pdf";
import { loadOffboardingSimilarityPdfReport } from "@/lib/offboarding-review-similarity-pdf-store";
import { buildOffboardingTemplatingReportHtml } from "@/lib/offboarding-review-templating-pdf";
import { loadOffboardingTemplatingPdfReport } from "@/lib/offboarding-review-templating-pdf-store";
import { buildOffboardingFeedbackFollowThroughReportHtml } from "@/lib/offboarding-feedback-follow-through-pdf";
import {
  loadOffboardingFeedbackFollowThroughPdfInput,
  loadOffboardingFeedbackFollowThroughPdfInputSync,
} from "@/lib/offboarding-feedback-follow-through-pdf-data";
import { buildOffboardingHighRejectionReportHtml } from "@/lib/offboarding-review-high-rejection-pdf";
import { loadOffboardingHighRejectionPdfInputSync } from "@/lib/offboarding-review-high-rejection-pdf-data";
import {
  buildOffboardingExpertAhtReportHtml,
} from "@/lib/offboarding-review-expert-aht-pdf";
import { resolveOffboardingExpertAhtPdfInput } from "@/lib/offboarding-review-expert-aht-pdf-data";
import { buildOffboardingRecentTasksReportHtml } from "@/lib/offboarding-recent-tasks-pdf";
import { loadOffboardingRecentTasksFeedbackAnalysis } from "@/lib/offboarding-recent-tasks-feedback-analysis-store";
import { fetchOffboardingUserRecentTasks } from "@/lib/offboarding-review-recent-tasks";
import { buildOffboardingUserTasksReportHtml } from "@/lib/offboarding-user-tasks-pdf";
import { loadOffboardingUserTasksPdfInput } from "@/lib/offboarding-user-tasks-pdf-data";
import { OFFBOARDING_COMBINED_REPORT_MAX_TASKS } from "@/lib/offboarding-review-shared";
import type { OffboardingReviewSeniorFlagDetail } from "@/lib/offboarding-review-senior-flag-notes";
import {
  renderOffboardingAuthenticityReportHtml,
} from "@/lib/offboarding-review-authenticity-pdf-render";

export type OffboardingReportKind =
  | "authenticity"
  | "pangram_writer_authenticity"
  | "similarity"
  | "templating"
  | "expert_aht"
  | "feedback_follow_through"
  | "high_rejection"
  | "tasks"
  | "recent_tasks";

export type OffboardingReportEntry = {
  kind: OffboardingReportKind;
  filename: string;
  html: string;
};

import type { OffboardingReviewSeniorFlagDetail } from "@/lib/offboarding-review-senior-flag-notes";

export type OffboardingUserReportsInput = {
  userId: string;
  email: string | null;
  displayName?: string | null;
  /** Why the user was flagged for offboarding review (cover page). */
  flagReason?: string | null;
  flaggedBy?: string | null;
  reviewerNotes?: string | null;
  seniorFlagDetails?: OffboardingReviewSeniorFlagDetail[];
  /** Task keys/ids tied to the flag import (cover page). */
  flaggedTaskIds?: string[];
  /** Relevant task ids for authenticity/Pangram report resolution. */
  relevantTaskIds?: string[];
  /** Fleet session cookie — loads prompt text for tasks not in the local library. */
  cookie?: string | null;
};

function resolveDisplayName(
  input: OffboardingUserReportsInput,
  fallback: string | null | undefined,
): string | null {
  return input.displayName?.trim() || fallback?.trim() || input.email?.trim() || null;
}

export async function collectCachedAnalysisReportEntries(
  prisma: PrismaClient,
  input: OffboardingUserReportsInput,
): Promise<OffboardingReportEntry[]> {
  const lookup = { userId: input.userId, email: input.email };
  const entries: OffboardingReportEntry[] = [];
  const relevantTaskIds =
    input.relevantTaskIds && input.relevantTaskIds.length > 0
      ? input.relevantTaskIds
      : input.flaggedTaskIds;

  const authenticity = await resolveOffboardingAuthenticityPdfReportForExport(prisma, {
    ...lookup,
    cookie: input.cookie,
    relevantTaskIds,
  });
  if (authenticity) {
    entries.push({
      kind: "authenticity",
      filename: "authenticity-report.html",
      html: renderOffboardingAuthenticityReportHtml(authenticity),
    });
  }

  const pangramWriterAuthenticity =
    await resolveOffboardingPangramWriterAuthenticityPdfReportForExport(prisma, {
      ...lookup,
      cookie: input.cookie,
      relevantTaskIds,
    });
  if (pangramWriterAuthenticity) {
    entries.push({
      kind: "pangram_writer_authenticity",
      filename: "pangram-writer-authenticity-report.html",
      html: renderOffboardingAuthenticityReportHtml(pangramWriterAuthenticity),
    });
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

function collectHighRejectionReportEntry(
  input: OffboardingUserReportsInput,
): OffboardingReportEntry | null {
  try {
    const pdfInput = loadOffboardingHighRejectionPdfInputSync({
      userId: input.userId,
      displayName: input.displayName ?? null,
      email: input.email,
      flagReason: input.flagReason ?? null,
    });
    return {
      kind: "high_rejection",
      filename: "high-rejection-report.html",
      html: buildOffboardingHighRejectionReportHtml(pdfInput),
    };
  } catch {
    return null;
  }
}

async function collectFeedbackFollowThroughReportEntry(
  input: OffboardingUserReportsInput,
): Promise<OffboardingReportEntry | null> {
  try {
    let pdfInput = loadOffboardingFeedbackFollowThroughPdfInputSync({
      userId: input.userId,
      displayName: input.displayName ?? null,
      email: input.email,
    });

    if (!pdfInput.sourceContext && input.cookie?.trim()) {
      try {
        pdfInput = await loadOffboardingFeedbackFollowThroughPdfInput({
          userId: input.userId,
          displayName: input.displayName ?? null,
          email: input.email,
          cookie: input.cookie,
        });
      } catch {
        // Keep the sync result when Fleet context enrichment fails.
      }
    }

    return {
      kind: "feedback_follow_through",
      filename: "feedback-follow-through-report.html",
      html: buildOffboardingFeedbackFollowThroughReportHtml(pdfInput),
    };
  } catch {
    return null;
  }
}

async function collectRecentTasksReportEntry(
  input: OffboardingUserReportsInput,
  options?: { omitFeedbackAnalysis?: boolean },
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

    const feedbackAnalysis = options?.omitFeedbackAnalysis
      ? null
      : loadOffboardingRecentTasksFeedbackAnalysis({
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

async function collectExpertAhtReportEntry(
  input: OffboardingUserReportsInput,
): Promise<OffboardingReportEntry | null> {
  const pdfInput = await resolveOffboardingExpertAhtPdfInput({
    userId: input.userId,
    email: input.email,
    displayName: input.displayName,
    cookie: input.cookie,
  });
  if (!pdfInput) return null;

  return {
    kind: "expert_aht",
    filename: "expert-aht-report.html",
    html: buildOffboardingExpertAhtReportHtml(pdfInput),
  };
}

export async function collectOffboardingReportEntries(
  prisma: PrismaClient,
  input: OffboardingUserReportsInput,
): Promise<OffboardingReportEntry[]> {
  const entries = await collectCachedAnalysisReportEntries(prisma, input);

  const expertAht = await collectExpertAhtReportEntry(input);
  if (expertAht) {
    entries.push(expertAht);
  }

  const feedbackFollowThrough = await collectFeedbackFollowThroughReportEntry(input);
  if (feedbackFollowThrough) {
    entries.push(feedbackFollowThrough);
  }

  const highRejection = collectHighRejectionReportEntry(input);
  if (highRejection) {
    entries.push(highRejection);
  }

  const recentTasks = await collectRecentTasksReportEntry(input, {
    omitFeedbackAnalysis: Boolean(feedbackFollowThrough),
  });
  if (recentTasks) {
    entries.push(recentTasks);
  }

  const tasks = await collectTasksReportEntry(prisma, input);
  if (tasks) {
    entries.push(tasks);
  }

  return entries;
}
