import "server-only";

import JSZip from "jszip";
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
import { renderOffboardingAuthenticityReportHtml } from "@/lib/offboarding-review-authenticity-pdf-render";

export type OffboardingReportZipKind =
  | "authenticity"
  | "similarity"
  | "templating"
  | "tasks"
  | "recent_tasks";

export type OffboardingReportZipEntry = {
  kind: OffboardingReportZipKind;
  filename: string;
  html: string;
};

export type OffboardingUserReportsZipInput = {
  userId: string;
  email: string | null;
  displayName?: string | null;
  /** Fleet session cookie — loads prompt text for tasks not in the local library. */
  cookie?: string | null;
};

function resolveDisplayName(
  input: OffboardingUserReportsZipInput,
  fallback: string | null | undefined,
): string | null {
  return input.displayName?.trim() || fallback?.trim() || input.email?.trim() || null;
}

export function collectCachedAnalysisReportEntries(
  input: OffboardingUserReportsZipInput,
): OffboardingReportZipEntry[] {
  const lookup = { userId: input.userId, email: input.email };
  const entries: OffboardingReportZipEntry[] = [];

  const authenticity = loadOffboardingAuthenticityPdfReport(lookup);
  if (authenticity) {
    entries.push({
      kind: "authenticity",
      filename: "authenticity-report.html",
      html: renderOffboardingAuthenticityReportHtml(authenticity),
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

async function collectRecentTasksReportEntry(
  input: OffboardingUserReportsZipInput,
): Promise<OffboardingReportZipEntry | null> {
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

export async function collectOffboardingReportEntries(
  prisma: PrismaClient,
  input: OffboardingUserReportsZipInput,
): Promise<OffboardingReportZipEntry[]> {
  const entries = collectCachedAnalysisReportEntries(input);

  const tasksInput = await loadOffboardingUserTasksPdfInput(prisma, {
    userId: input.userId,
    email: input.email,
    displayName: input.displayName,
    cookie: input.cookie ?? null,
  });
  if (tasksInput.tasks.length > 0) {
    entries.push({
      kind: "tasks",
      filename: "tasks.html",
      html: buildOffboardingUserTasksReportHtml(tasksInput),
    });
  }

  const recentTasks = await collectRecentTasksReportEntry(input);
  if (recentTasks) {
    entries.push(recentTasks);
  }

  return entries;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function zipFilename(input: OffboardingUserReportsZipInput): string {
  const label = slugify(
    input.displayName?.trim() ||
      input.email?.trim() ||
      input.userId.slice(0, 8) ||
      "user",
  );
  const dateLabel = new Date().toISOString().slice(0, 10);
  return `offboarding-reports-${label}-${dateLabel}.zip`;
}

export async function buildOffboardingUserReportsZip(
  prisma: PrismaClient,
  input: OffboardingUserReportsZipInput,
): Promise<
  | {
      archive: Uint8Array;
      filename: string;
      included: OffboardingReportZipKind[];
    }
  | { error: string; status: 404 }
> {
  const entries = await collectOffboardingReportEntries(prisma, input);
  if (entries.length === 0) {
    return {
      error:
        "No reports found for this user. Run analyses and/or Get My Tasks first.",
      status: 404,
    };
  }

  const zip = new JSZip();
  const generatedAtIso = new Date().toISOString();
  const included: OffboardingReportZipKind[] = [];

  for (const entry of entries) {
    zip.file(`reports/${entry.filename}`, entry.html);
    included.push(entry.kind);
  }

  zip.file(
    "manifest.json",
    JSON.stringify(
      {
        generatedAtIso,
        userId: input.userId,
        email: input.email,
        displayName: input.displayName ?? null,
        reportCount: included.length,
        reports: entries.map((entry) => ({
          kind: entry.kind,
          file: `reports/${entry.filename}`,
        })),
        note: "Open each HTML report in a browser and use Print → Save as PDF if you need PDF files.",
      },
      null,
      2,
    ),
  );

  const archive = await zip.generateAsync({ type: "uint8array" });
  return {
    archive,
    filename: zipFilename(input),
    included,
  };
}
