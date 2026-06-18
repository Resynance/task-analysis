import type { PrismaClient } from "@/generated/prisma/client";
import { offboardingSnapshotKey } from "@/lib/offboarding-review";
import { runOffboardingPangramWriterAuthenticityReport } from "@/lib/offboarding-review-pangram-writer-authenticity-run";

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
      const result = await runOffboardingPangramWriterAuthenticityReport(prisma, input);
      job.status = result.error ? "failed" : "succeeded";
      job.error = result.error;
    } catch (error) {
      job.status = "failed";
      job.error =
        error instanceof Error
          ? error.message
          : "Failed to run Pangram writer authenticity report";
    } finally {
      job.finishedAtIso = new Date().toISOString();
    }
  })();

  return job;
}
