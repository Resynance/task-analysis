import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { loadOffboardingResultSnapshotForUser } from "@/lib/offboarding-review";
import {
  buildAuthenticityPdfInputFromPangramAnalysis,
  buildAuthenticityPdfInputFromPangramWriterAnalysis,
  loadOffboardingAuthenticityPdfReportEnriched,
  loadOffboardingPangramWriterAuthenticityPdfReportEnriched,
  saveOffboardingAuthenticityPdfReport,
  saveOffboardingPangramWriterAuthenticityPdfReport,
  type OffboardingAuthenticityPdfInput,
} from "@/lib/offboarding-review-authenticity-pdf";
import { analyzeOffboardingAuthenticityExtended } from "@/lib/offboarding-review-pangram-authenticity";
import { analyzeOffboardingPangramWriterAuthenticity } from "@/lib/offboarding-review-pangram-writer-authenticity";
import { resolveOffboardingReportRelevantTaskIds } from "@/lib/offboarding-review-report-task-ids";
import {
  OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS,
  OFFBOARDING_PANGRAM_WRITER_AUTHENTICITY_MAX_TASKS,
  offboardingPrimaryAuthenticitySnapshot,
} from "@/lib/offboarding-review-shared";
import type { UserTaskAuthenticityPdfInput } from "@/lib/user-task-authenticity-pdf";

export type OffboardingAuthenticityPdfLookup = {
  userId: string;
  email: string | null;
  relevantTaskIds?: string[];
  cookie?: string | null;
};

/** Load cached authenticity PDF input, regenerating when missing but the dashboard shows completed. */
export async function resolveOffboardingAuthenticityPdfReportForExport(
  prisma: PrismaClient,
  input: OffboardingAuthenticityPdfLookup,
): Promise<OffboardingAuthenticityPdfInput | UserTaskAuthenticityPdfInput | null> {
  const lookup = { userId: input.userId, email: input.email };

  const cached = await loadOffboardingAuthenticityPdfReportEnriched(prisma, lookup, {
    persist: true,
  });
  if (cached) return cached;

  const cookie = input.cookie?.trim();
  if (!cookie) return null;

  const snapshot = loadOffboardingResultSnapshotForUser(lookup);
  if (offboardingPrimaryAuthenticitySnapshot(snapshot).status !== "completed") {
    return null;
  }

  const relevantTaskIds = await resolveOffboardingReportRelevantTaskIds(prisma, {
    userId: input.userId,
    email: input.email,
    relevantTaskIds: input.relevantTaskIds,
  });
  const analysis = await analyzeOffboardingAuthenticityExtended(prisma, {
    userId: input.userId,
    cookie,
    maxTasks: OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS,
    relevantTaskIds,
  });
  if (analysis.loadError || analysis.llmError || analysis.tasks.length === 0) {
    return null;
  }

  const report = buildAuthenticityPdfInputFromPangramAnalysis(
    analysis,
    undefined,
    "extended",
  );
  await saveOffboardingAuthenticityPdfReport(lookup, report);
  return report;
}

/** Load cached Pangram writer authenticity PDF input, regenerating when missing but completed. */
export async function resolveOffboardingPangramWriterAuthenticityPdfReportForExport(
  prisma: PrismaClient,
  input: OffboardingAuthenticityPdfLookup,
): Promise<OffboardingAuthenticityPdfInput | null> {
  const lookup = { userId: input.userId, email: input.email };

  const cached = await loadOffboardingPangramWriterAuthenticityPdfReportEnriched(
    prisma,
    lookup,
    { persist: true },
  );
  if (cached) return cached;

  const snapshot = loadOffboardingResultSnapshotForUser(lookup);
  if (snapshot.pangramWriterAuthenticity.status !== "completed") {
    return null;
  }

  const relevantTaskIds = await resolveOffboardingReportRelevantTaskIds(prisma, {
    userId: input.userId,
    email: input.email,
    relevantTaskIds: input.relevantTaskIds,
  });
  const analysis = await analyzeOffboardingPangramWriterAuthenticity(prisma, {
    userId: input.userId,
    maxTasks: OFFBOARDING_PANGRAM_WRITER_AUTHENTICITY_MAX_TASKS,
    relevantTaskIds,
  });
  if (analysis.loadError || analysis.pangramError || analysis.tasks.length === 0) {
    return null;
  }

  const report = buildAuthenticityPdfInputFromPangramWriterAnalysis(analysis);
  await saveOffboardingPangramWriterAuthenticityPdfReport(lookup, report);
  return report;
}
