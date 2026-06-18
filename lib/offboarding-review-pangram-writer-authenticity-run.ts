import type { PrismaClient } from "@/generated/prisma/client";
import { upsertOffboardingResultSnapshot } from "@/lib/offboarding-review";
import { summarizeOffboardingPangramAuthenticity } from "@/lib/offboarding-review-authenticity-summary";
import {
  buildAuthenticityPdfInputFromPangramWriterAnalysis,
  OFFBOARDING_AUTHENTICITY_HIGH_PROBABILITY_SCORE,
  saveOffboardingPangramWriterAuthenticityPdfReport,
} from "@/lib/offboarding-review-authenticity-pdf";
import { analyzeOffboardingPangramWriterAuthenticity } from "@/lib/offboarding-review-pangram-writer-authenticity";
import { resolveOffboardingReportRelevantTaskIds } from "@/lib/offboarding-review-report-task-ids";
import { OFFBOARDING_PANGRAM_WRITER_AUTHENTICITY_MAX_TASKS } from "@/lib/offboarding-review-shared";

export type OffboardingPangramWriterAuthenticityRunResult = {
  error: string | null;
};

export async function runOffboardingPangramWriterAuthenticityReport(
  prisma: PrismaClient,
  input: {
    userId: string;
    email: string | null;
    relevantTaskIds?: string[];
  },
): Promise<OffboardingPangramWriterAuthenticityRunResult> {
  try {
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
    const checkedAtIso = new Date().toISOString();
    const summary = summarizeOffboardingPangramAuthenticity(
      analysis.tasks,
      OFFBOARDING_AUTHENTICITY_HIGH_PROBABILITY_SCORE,
    );
    const error = analysis.pangramError ?? analysis.loadError;

    if (analysis.tasks.length > 0 && !error) {
      await saveOffboardingPangramWriterAuthenticityPdfReport(
        { userId: input.userId, email: input.email },
        buildAuthenticityPdfInputFromPangramWriterAnalysis(analysis, checkedAtIso),
      );
    }

    await upsertOffboardingResultSnapshot(
      { userId: input.userId, email: input.email },
      (previous) => ({
        ...previous,
        pangramWriterAuthenticity: {
          status: error ? "failed" : "completed",
          checkedAtIso,
          taskCount: summary.total,
          highRiskCount: summary.highRiskCount,
          maxAiScore: summary.maxAiScore,
          error,
        },
      }),
    );
    return { error };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to run Pangram writer authenticity report";
    await upsertOffboardingResultSnapshot(
      { userId: input.userId, email: input.email },
      (previous) => ({
        ...previous,
        pangramWriterAuthenticity: {
          ...previous.pangramWriterAuthenticity,
          status: "failed",
          checkedAtIso: new Date().toISOString(),
          error: message,
        },
      }),
    );
    return { error: message };
  }
}
