import type { PrismaClient } from "@/generated/prisma/client";
import { runOffboardingAuthenticityReport } from "@/lib/offboarding-review-authenticity-run";
import { offboardingSnapshotKey } from "@/lib/offboarding-review";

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
    const result = await runOffboardingAuthenticityReport(prisma, input);
    job.status = result.error ? "failed" : "succeeded";
    job.error = result.error;
    job.finishedAtIso = new Date().toISOString();
  })();

  return job;
}

export { offboardingPangramTaskAiScore } from "@/lib/offboarding-review-authenticity-types";
