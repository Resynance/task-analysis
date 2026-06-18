import type { PrismaClient } from "@/generated/prisma/client";
import { upsertOffboardingResultSnapshot } from "@/lib/offboarding-review";
import { summarizeOffboardingAuthenticity } from "@/lib/offboarding-review-authenticity-summary";
import {
  buildAuthenticityPdfInputFromPangramAnalysis,
  OFFBOARDING_AUTHENTICITY_HIGH_PROBABILITY_SCORE,
  saveOffboardingAuthenticityPdfReport,
} from "@/lib/offboarding-review-authenticity-pdf";
import { analyzeOffboardingAuthenticityExtended } from "@/lib/offboarding-review-pangram-authenticity";
import { resolveOffboardingReportRelevantTaskIds } from "@/lib/offboarding-review-report-task-ids";
import { OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS } from "@/lib/offboarding-review-shared";

export type OffboardingAuthenticityRunResult = {
  error: string | null;
};

export async function runOffboardingAuthenticityReport(
  prisma: PrismaClient,
  input: {
    userId: string;
    email: string | null;
    cookie?: string | null;
    relevantTaskIds?: string[];
  },
): Promise<OffboardingAuthenticityRunResult> {
  try {
    const relevantTaskIds = await resolveOffboardingReportRelevantTaskIds(prisma, {
      userId: input.userId,
      email: input.email,
      relevantTaskIds: input.relevantTaskIds,
    });
    const analysis = await analyzeOffboardingAuthenticityExtended(prisma, {
      userId: input.userId,
      cookie: input.cookie,
      maxTasks: OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS,
      relevantTaskIds,
    });
    const checkedAtIso = new Date().toISOString();
    const summary = summarizeOffboardingAuthenticity(
      analysis.tasks,
      OFFBOARDING_AUTHENTICITY_HIGH_PROBABILITY_SCORE,
      analysis.llmSummary,
    );
    const error = analysis.llmError ?? analysis.loadError;

    if (analysis.tasks.length > 0) {
      await saveOffboardingAuthenticityPdfReport(
        { userId: input.userId, email: input.email },
        buildAuthenticityPdfInputFromPangramAnalysis(analysis, checkedAtIso, "extended"),
      );
    }

    await upsertOffboardingResultSnapshot(
      { userId: input.userId, email: input.email },
      (previous) => ({
        ...previous,
        authenticity: {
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
      error instanceof Error ? error.message : "Failed to run offboarding authenticity report";
    await upsertOffboardingResultSnapshot(
      { userId: input.userId, email: input.email },
      (previous) => ({
        ...previous,
        authenticity: {
          ...previous.authenticity,
          status: "failed",
          checkedAtIso: new Date().toISOString(),
          error: message,
        },
      }),
    );
    return { error: message };
  }
}
