import type { PrismaClient } from "@/generated/prisma/client";
import { runOffboardingHighRejectionReport } from "@/lib/offboarding-review-high-rejection";
import { offboardingSnapshotKey } from "@/lib/offboarding-review";

type JobStatus = "idle" | "running" | "succeeded" | "failed";

export type OffboardingHighRejectionJob = {
  key: string;
  userId: string;
  email: string | null;
  status: JobStatus;
  startedAtIso: string | null;
  finishedAtIso: string | null;
  error: string | null;
};

type InternalState = {
  byKey: Record<string, OffboardingHighRejectionJob>;
};

function jobStorageKey(userId: string, email: string | null): string | null {
  const base = offboardingSnapshotKey(userId, email);
  if (!base) return null;
  return `${base}:high-rejection`;
}

function state(): InternalState {
  const g = globalThis as typeof globalThis & {
    __offboardingHighRejectionJobs?: InternalState;
  };
  if (!g.__offboardingHighRejectionJobs) {
    g.__offboardingHighRejectionJobs = { byKey: {} };
  }
  return g.__offboardingHighRejectionJobs;
}

export function getOffboardingHighRejectionJob(
  userId: string,
  email: string | null,
): OffboardingHighRejectionJob | null {
  const key = jobStorageKey(userId, email);
  if (!key) return null;
  return state().byKey[key] ?? null;
}

export function startOffboardingHighRejectionJob(
  prisma: PrismaClient,
  input: {
    userId: string;
    email: string | null;
    cookie: string;
    displayName: string;
    relevantTaskIds?: string[];
  },
): OffboardingHighRejectionJob {
  const key = jobStorageKey(input.userId, input.email);
  if (!key) {
    throw new Error("Cannot start high rejection job without user key");
  }
  const existing = state().byKey[key];
  if (existing?.status === "running") return existing;

  const job: OffboardingHighRejectionJob = {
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
      const result = await runOffboardingHighRejectionReport(prisma, {
        cookie: input.cookie,
        userId: input.userId,
        email: input.email,
        displayName: input.displayName,
        relevantTaskIds: input.relevantTaskIds,
      });
      job.status = result.snapshot.status === "failed" ? "failed" : "succeeded";
      job.error = result.snapshot.error;
    } catch (error) {
      job.status = "failed";
      job.error =
        error instanceof Error
          ? error.message
          : "Failed to run high rejection report";
    } finally {
      job.finishedAtIso = new Date().toISOString();
    }
  })();

  return job;
}
