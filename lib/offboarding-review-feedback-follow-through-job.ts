import type { PrismaClient } from "@/generated/prisma/client";
import { runOffboardingFeedbackFollowThrough } from "@/lib/offboarding-review-feedback-follow-through";
import { offboardingSnapshotKey } from "@/lib/offboarding-review";

type JobStatus = "idle" | "running" | "succeeded" | "failed";

export type OffboardingFeedbackFollowThroughJob = {
  key: string;
  userId: string;
  email: string | null;
  status: JobStatus;
  startedAtIso: string | null;
  finishedAtIso: string | null;
  error: string | null;
};

type InternalState = {
  byKey: Record<string, OffboardingFeedbackFollowThroughJob>;
};

function jobStorageKey(userId: string, email: string | null): string | null {
  const base = offboardingSnapshotKey(userId, email);
  if (!base) return null;
  return `${base}:feedback-follow-through`;
}

function state(): InternalState {
  const g = globalThis as typeof globalThis & {
    __offboardingFeedbackFollowThroughJobs?: InternalState;
  };
  if (!g.__offboardingFeedbackFollowThroughJobs) {
    g.__offboardingFeedbackFollowThroughJobs = { byKey: {} };
  }
  return g.__offboardingFeedbackFollowThroughJobs;
}

export function getOffboardingFeedbackFollowThroughJob(
  userId: string,
  email: string | null,
): OffboardingFeedbackFollowThroughJob | null {
  const key = jobStorageKey(userId, email);
  if (!key) return null;
  return state().byKey[key] ?? null;
}

export function startOffboardingFeedbackFollowThroughJob(
  prisma: PrismaClient,
  input: {
    userId: string;
    email: string | null;
    cookie: string;
    displayName: string;
    relevantTaskIds?: string[];
  },
): OffboardingFeedbackFollowThroughJob {
  const key = jobStorageKey(input.userId, input.email);
  if (!key) {
    throw new Error("Cannot start feedback follow-through job without user key");
  }
  const existing = state().byKey[key];
  if (existing?.status === "running") return existing;

  const job: OffboardingFeedbackFollowThroughJob = {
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
      const result = await runOffboardingFeedbackFollowThrough(prisma, {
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
          : "Failed to run feedback follow-through report";
    } finally {
      job.finishedAtIso = new Date().toISOString();
    }
  })();

  return job;
}
