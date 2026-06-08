import type { PrismaClient } from "@/generated/prisma/client";
import { analyzeOffboardingAuthenticityExtended } from "@/lib/offboarding-review-pangram-authenticity";
import { summarizeOffboardingAuthenticity } from "@/lib/offboarding-review-authenticity-summary";
import {
  buildAuthenticityPdfInputFromPangramAnalysis,
  OFFBOARDING_AUTHENTICITY_HIGH_PROBABILITY_SCORE,
  saveOffboardingAuthenticityPdfReport,
} from "@/lib/offboarding-review-authenticity-pdf";
import { resolveOffboardingReportRelevantTaskIds } from "@/lib/offboarding-review-report-task-ids";
import { OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS } from "@/lib/offboarding-review-shared";
import {
  offboardingSnapshotKey,
  upsertOffboardingResultSnapshot,
} from "@/lib/offboarding-review";

type JobStatus = "idle" | "running" | "succeeded" | "failed";

export type OffboardingAuthenticityJob = {
  key: string;
  userId: string;
  email: string | null;
  status: JobStatus;
  startedAtIso: string | null;
  finishedAtIso: string | null;
  error: string | null;
};

type InternalState = {
  byKey: Record<string, OffboardingAuthenticityJob>;
};

function jobStorageKey(userId: string, email: string | null): string | null {
  return offboardingSnapshotKey(userId, email);
}

function state(): InternalState {
  const g = globalThis as typeof globalThis & {
    __offboardingAuthenticityJobs?: InternalState;
  };
  if (!g.__offboardingAuthenticityJobs) {
    g.__offboardingAuthenticityJobs = { byKey: {} };
  }
  return g.__offboardingAuthenticityJobs;
}

export function getOffboardingAuthenticityJob(
  userId: string,
  email: string | null,
): OffboardingAuthenticityJob | null {
  const key = jobStorageKey(userId, email);
  if (!key) return null;
  return state().byKey[key] ?? null;
}

export function startOffboardingAuthenticityJob(
  prisma: PrismaClient,
  input: {
    userId: string;
    email: string | null;
    cookie?: string | null;
    relevantTaskIds?: string[];
  },
): OffboardingAuthenticityJob {
  const key = jobStorageKey(input.userId, input.email);
  if (!key) {
    throw new Error("Cannot start authenticity job without user key");
  }
  const existing = state().byKey[key];
  if (existing?.status === "running") return existing;

  const job: OffboardingAuthenticityJob = {
    key,
    userId: input.userId,
    email: input.email,
    status: "running",
    startedAtIso: new Date().toISOString(),
    finishedAtIso: null,
    error: null,
  };
  state().byKey[key] = job;

  void (async () => {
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
      job.status = error ? "failed" : "succeeded";
      job.error = error;
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to run offboarding authenticity report";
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
      job.status = "failed";
      job.error = message;
    } finally {
      job.finishedAtIso = new Date().toISOString();
    }
  })();

  return job;
}

export { offboardingPangramTaskAiScore } from "@/lib/offboarding-review-authenticity-types";
