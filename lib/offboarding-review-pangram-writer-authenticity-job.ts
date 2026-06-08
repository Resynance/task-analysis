import type { PrismaClient } from "@/generated/prisma/client";
import { summarizeOffboardingPangramAuthenticity } from "@/lib/offboarding-review-authenticity-summary";
import {
  buildAuthenticityPdfInputFromPangramWriterAnalysis,
  OFFBOARDING_AUTHENTICITY_HIGH_PROBABILITY_SCORE,
  saveOffboardingPangramWriterAuthenticityPdfReport,
} from "@/lib/offboarding-review-authenticity-pdf";
import { analyzeOffboardingPangramWriterAuthenticity } from "@/lib/offboarding-review-pangram-writer-authenticity";
import { resolveOffboardingReportRelevantTaskIds } from "@/lib/offboarding-review-report-task-ids";
import { OFFBOARDING_PANGRAM_WRITER_AUTHENTICITY_MAX_TASKS } from "@/lib/offboarding-review-shared";
import {
  offboardingSnapshotKey,
  upsertOffboardingResultSnapshot,
} from "@/lib/offboarding-review";

type JobStatus = "idle" | "running" | "succeeded" | "failed";

export type OffboardingPangramWriterAuthenticityJob = {
  key: string;
  userId: string;
  email: string | null;
  status: JobStatus;
  startedAtIso: string | null;
  finishedAtIso: string | null;
  error: string | null;
};

type InternalState = {
  byKey: Record<string, OffboardingPangramWriterAuthenticityJob>;
};

function jobStorageKey(userId: string, email: string | null): string | null {
  const base = offboardingSnapshotKey(userId, email);
  if (!base) return null;
  return `${base}:pangram-writer`;
}

function state(): InternalState {
  const g = globalThis as typeof globalThis & {
    __offboardingPangramWriterAuthenticityJobs?: InternalState;
  };
  if (!g.__offboardingPangramWriterAuthenticityJobs) {
    g.__offboardingPangramWriterAuthenticityJobs = { byKey: {} };
  }
  return g.__offboardingPangramWriterAuthenticityJobs;
}

export function getOffboardingPangramWriterAuthenticityJob(
  userId: string,
  email: string | null,
): OffboardingPangramWriterAuthenticityJob | null {
  const key = jobStorageKey(userId, email);
  if (!key) return null;
  return state().byKey[key] ?? null;
}

export function startOffboardingPangramWriterAuthenticityJob(
  prisma: PrismaClient,
  input: {
    userId: string;
    email: string | null;
    relevantTaskIds?: string[];
  },
): OffboardingPangramWriterAuthenticityJob {
  const key = jobStorageKey(input.userId, input.email);
  if (!key) {
    throw new Error("Cannot start Pangram writer authenticity job without user key");
  }
  const existing = state().byKey[key];
  if (existing?.status === "running") return existing;

  const job: OffboardingPangramWriterAuthenticityJob = {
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
      job.status = error ? "failed" : "succeeded";
      job.error = error;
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
      job.status = "failed";
      job.error = message;
    } finally {
      job.finishedAtIso = new Date().toISOString();
    }
  })();

  return job;
}
