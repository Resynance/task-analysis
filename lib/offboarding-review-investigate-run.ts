import type { PrismaClient } from "@/generated/prisma/client";
import { resolveFleetCookieForRequest } from "@/lib/fleet-session-api";
import { runOffboardingAuthenticityReport } from "@/lib/offboarding-review-authenticity-run";
import { runOffboardingFeedbackFollowThrough } from "@/lib/offboarding-review-feedback-follow-through";
import { runOffboardingHighRejectionReport } from "@/lib/offboarding-review-high-rejection";
import { runOffboardingPangramWriterAuthenticityReport } from "@/lib/offboarding-review-pangram-writer-authenticity-run";
import type {
  OffboardingInvestigateRun,
  OffboardingInvestigateStep,
  OffboardingInvestigateStepId,
} from "@/lib/offboarding-review-investigate-run-types";
import {
  listActiveOffboardingInvestigateRunIds,
  loadActiveOffboardingInvestigateRunForUser,
  loadOffboardingInvestigateRun,
  newInvestigateRunId,
  saveOffboardingInvestigateRun,
} from "@/lib/offboarding-review-investigate-run-store";
import {
  loadOffboardingReviewDashboard,
  offboardingSnapshotKey,
  runOffboardingChecksForUser,
} from "@/lib/offboarding-review";
import type { OffboardingReviewRoster } from "@/lib/offboarding-review-roster";
import {
  personFlaggedForHighTaskRejectionRate,
  personFlaggedForIgnoringFeedback,
  type OffboardingReviewPerson,
} from "@/lib/offboarding-review-shared";

const FATAL_INVESTIGATE_STEPS = new Set<OffboardingInvestigateStepId>([
  "authenticity",
  "pangram_writer_authenticity",
  "feedback_follow_through",
  "high_rejection",
]);

const STEP_LABELS: Record<OffboardingInvestigateStepId, string> = {
  authenticity: "Authenticity report",
  pangram_writer_authenticity: "Pangram authenticity report",
  similarity: "Similarity check",
  templating: "Templating check",
  feedback_follow_through: "Feedback follow-through report",
  high_rejection: "Task rejection report",
};

export function buildOffboardingInvestigateSteps(
  person: Pick<OffboardingReviewPerson, "notes" | "source" | "conclusion">,
  roster: OffboardingReviewRoster = "task_writers",
): OffboardingInvestigateStepId[] {
  const coreAuthenticityStep: OffboardingInvestigateStepId =
    roster === "task_writers" ? "pangram_writer_authenticity" : "authenticity";
  const steps: OffboardingInvestigateStepId[] = [
    coreAuthenticityStep,
    "similarity",
    "templating",
  ];
  if (roster === "task_writers") {
    steps.push("high_rejection");
  } else if (personFlaggedForHighTaskRejectionRate(person)) {
    steps.push("high_rejection");
  }
  if (personFlaggedForIgnoringFeedback(person)) {
    steps.push("feedback_follow_through");
  }
  return steps;
}

function initialSteps(stepIds: OffboardingInvestigateStepId[]): OffboardingInvestigateStep[] {
  return stepIds.map((id) => ({
    id,
    label: STEP_LABELS[id],
    status: "pending",
    startedAtIso: null,
    finishedAtIso: null,
    error: null,
  }));
}

function findStep(run: OffboardingInvestigateRun, stepId: OffboardingInvestigateStepId) {
  const step = run.steps.find((row) => row.id === stepId);
  if (!step) throw new Error(`Missing investigate step: ${stepId}`);
  return step;
}

async function persistStep(
  run: OffboardingInvestigateRun,
  stepId: OffboardingInvestigateStepId,
  patch: Partial<OffboardingInvestigateStep>,
): Promise<void> {
  const step = findStep(run, stepId);
  Object.assign(step, patch);
  await saveOffboardingInvestigateRun(run);
}

type InvestigateExecutionContext = {
  prisma: PrismaClient;
  cookie: string;
  userId: string;
  email: string | null;
  displayName: string;
  relevantTaskIds?: string[];
};

async function executeInvestigateStep(
  run: OffboardingInvestigateRun,
  stepId: OffboardingInvestigateStepId,
  ctx: InvestigateExecutionContext,
): Promise<{ fatal: boolean; error: string | null }> {
  const startedAtIso = new Date().toISOString();
  await persistStep(run, stepId, { status: "running", startedAtIso, error: null });

  try {
    if (stepId === "authenticity") {
      const result = await runOffboardingAuthenticityReport(ctx.prisma, {
        userId: ctx.userId,
        email: ctx.email,
        cookie: ctx.cookie,
        relevantTaskIds: ctx.relevantTaskIds,
      });
      const error = result.error;
      await persistStep(run, stepId, {
        status: error ? "failed" : "succeeded",
        finishedAtIso: new Date().toISOString(),
        error,
      });
      return { fatal: Boolean(error), error };
    }

    if (stepId === "pangram_writer_authenticity") {
      const result = await runOffboardingPangramWriterAuthenticityReport(ctx.prisma, {
        userId: ctx.userId,
        email: ctx.email,
        relevantTaskIds: ctx.relevantTaskIds,
      });
      const error = result.error;
      await persistStep(run, stepId, {
        status: error ? "failed" : "succeeded",
        finishedAtIso: new Date().toISOString(),
        error,
      });
      return { fatal: Boolean(error), error };
    }

    if (stepId === "similarity") {
      await runOffboardingChecksForUser(ctx.prisma, {
        userId: ctx.userId,
        email: ctx.email,
        mode: "similarity",
        relevantTaskIds: ctx.relevantTaskIds,
      });
      await persistStep(run, stepId, {
        status: "succeeded",
        finishedAtIso: new Date().toISOString(),
        error: null,
      });
      return { fatal: false, error: null };
    }

    if (stepId === "templating") {
      await runOffboardingChecksForUser(ctx.prisma, {
        userId: ctx.userId,
        email: ctx.email,
        mode: "templating",
        relevantTaskIds: ctx.relevantTaskIds,
      });
      await persistStep(run, stepId, {
        status: "succeeded",
        finishedAtIso: new Date().toISOString(),
        error: null,
      });
      return { fatal: false, error: null };
    }

    if (stepId === "feedback_follow_through") {
      const result = await runOffboardingFeedbackFollowThrough(ctx.prisma, {
        cookie: ctx.cookie,
        userId: ctx.userId,
        email: ctx.email,
        displayName: ctx.displayName,
        relevantTaskIds: ctx.relevantTaskIds,
      });
      const error =
        result.snapshot.status === "failed" ? result.snapshot.error ?? "Report failed" : null;
      await persistStep(run, stepId, {
        status: error ? "failed" : "succeeded",
        finishedAtIso: new Date().toISOString(),
        error,
      });
      return { fatal: Boolean(error), error };
    }

    const result = await runOffboardingHighRejectionReport(ctx.prisma, {
      cookie: ctx.cookie,
      userId: ctx.userId,
      email: ctx.email,
      displayName: ctx.displayName,
      relevantTaskIds: ctx.relevantTaskIds,
    });
    const error =
      result.snapshot.status === "failed" ? result.snapshot.error ?? "Report failed" : null;
    await persistStep(run, stepId, {
      status: error ? "failed" : "succeeded",
      finishedAtIso: new Date().toISOString(),
      error,
    });
    return { fatal: Boolean(error), error };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Step failed";
    await persistStep(run, stepId, {
      status: "failed",
      finishedAtIso: new Date().toISOString(),
      error: message,
    });
    const fatal =
      stepId === "authenticity" ||
      stepId === "pangram_writer_authenticity" ||
      stepId === "feedback_follow_through" ||
      stepId === "high_rejection";
    return { fatal, error: message };
  }
}

type InvestigateExecutorState = {
  executingRunIds: Set<string>;
  resumeBootstrapped: boolean;
};

function executorState(): InvestigateExecutorState {
  const g = globalThis as typeof globalThis & {
    __offboardingInvestigateExecutor?: InvestigateExecutorState;
  };
  if (!g.__offboardingInvestigateExecutor) {
    g.__offboardingInvestigateExecutor = {
      executingRunIds: new Set(),
      resumeBootstrapped: false,
    };
  }
  return g.__offboardingInvestigateExecutor;
}

export function normalizeOffboardingInvestigateRunForResume(
  run: OffboardingInvestigateRun,
): OffboardingInvestigateRun {
  if (run.status !== "running") return run;

  for (const step of run.steps) {
    if (step.status === "running") {
      step.status = "pending";
      step.startedAtIso = null;
      step.finishedAtIso = null;
      step.error = null;
    }
  }

  const fatalFailed = run.steps.find(
    (step) => step.status === "failed" && FATAL_INVESTIGATE_STEPS.has(step.id),
  );
  if (fatalFailed) {
    run.status = "failed";
    run.error = fatalFailed.error ?? "Investigate run failed";
    run.finishedAtIso = run.finishedAtIso ?? new Date().toISOString();
  } else {
    run.error = null;
  }

  return run;
}

export function scheduleOffboardingInvestigateRunExecution(
  prisma: PrismaClient,
  runId: string,
): boolean {
  const state = executorState();
  if (state.executingRunIds.has(runId)) return false;
  state.executingRunIds.add(runId);

  void (async () => {
    try {
      const cookie = await resolveFleetCookieForRequest();
      await executeOffboardingInvestigateRun(prisma, runId, cookie);
    } catch (error) {
      const failed = await loadOffboardingInvestigateRun(runId);
      if (!failed || failed.status !== "running") return;
      failed.status = "failed";
      failed.error = error instanceof Error ? error.message : "Investigate run failed";
      failed.finishedAtIso = new Date().toISOString();
      await saveOffboardingInvestigateRun(failed);
    } finally {
      state.executingRunIds.delete(runId);
    }
  })();

  return true;
}

export async function resumeOffboardingInvestigateRun(
  prisma: PrismaClient,
  runId: string,
): Promise<OffboardingInvestigateRun | null> {
  const loaded = await loadOffboardingInvestigateRun(runId);
  if (!loaded || loaded.status !== "running") return loaded;

  const run = normalizeOffboardingInvestigateRunForResume(loaded);
  await saveOffboardingInvestigateRun(run);
  if (run.status !== "running") return run;

  scheduleOffboardingInvestigateRunExecution(prisma, run.runId);
  return run;
}

export async function resumeStuckOffboardingInvestigateRuns(
  prisma: PrismaClient,
): Promise<{ resumedRunIds: string[] }> {
  const runIds = await listActiveOffboardingInvestigateRunIds();
  const resumedRunIds: string[] = [];
  for (const runId of runIds) {
    const run = await resumeOffboardingInvestigateRun(prisma, runId);
    if (run?.status === "running") resumedRunIds.push(run.runId);
  }
  return { resumedRunIds };
}

export async function ensureStuckOffboardingInvestigateRunsResumed(
  prisma: PrismaClient,
): Promise<void> {
  const state = executorState();
  if (state.resumeBootstrapped) return;
  state.resumeBootstrapped = true;
  void resumeStuckOffboardingInvestigateRuns(prisma);
}

async function executeOffboardingInvestigateRun(
  prisma: PrismaClient,
  runId: string,
  cookie: string,
): Promise<void> {
  const run = await loadOffboardingInvestigateRun(runId);
  if (!run || run.status !== "running") return;

  const ctx: InvestigateExecutionContext = {
    prisma,
    cookie,
    userId: run.userId,
    email: run.email,
    displayName: run.displayName,
    relevantTaskIds:
      run.relevantTaskIds.length > 0 ? run.relevantTaskIds : undefined,
  };

  for (const step of run.steps) {
    if (step.status === "succeeded" || step.status === "skipped") continue;
    const outcome = await executeInvestigateStep(run, step.id, ctx);
    if (outcome.fatal) {
      run.status = "failed";
      run.error = outcome.error;
      run.finishedAtIso = new Date().toISOString();
      await saveOffboardingInvestigateRun(run);
      return;
    }
  }

  run.status = "succeeded";
  run.error = null;
  run.finishedAtIso = new Date().toISOString();
  await saveOffboardingInvestigateRun(run);
}

export async function findOffboardingReviewPerson(input: {
  prisma: PrismaClient;
  userId: string;
  email: string | null;
  roster?: OffboardingReviewRoster;
}): Promise<OffboardingReviewPerson | null> {
  const dashboard = await loadOffboardingReviewDashboard(input.prisma, {
    roster: input.roster ?? "task_writers",
  });
  const userIdLower = input.userId.trim().toLowerCase();
  const emailLower = input.email?.trim().toLowerCase() ?? null;
  return (
    dashboard.users.find(
      (user) =>
        user.userId?.toLowerCase() === userIdLower ||
        (emailLower != null && user.csvEmail?.toLowerCase() === emailLower),
    ) ?? null
  );
}

export type StartOffboardingInvestigateRunInput = {
  userId: string;
  email?: string | null;
  displayName?: string | null;
  relevantTaskIds?: string[];
  roster?: OffboardingReviewRoster;
  notes?: string | null;
  source?: string | null;
  conclusion?: string | null;
};

export async function startOffboardingInvestigateRun(
  prisma: PrismaClient,
  input: StartOffboardingInvestigateRunInput,
): Promise<OffboardingInvestigateRun> {
  const userId = input.userId.trim();
  const email = input.email?.trim().toLowerCase() ?? null;
  const userKey = offboardingSnapshotKey(userId, email);
  if (!userKey) {
    throw new Error("Cannot start investigate run without user id or email");
  }

  const existing = await loadActiveOffboardingInvestigateRunForUser(userKey);
  if (existing) {
    return (await resumeOffboardingInvestigateRun(prisma, existing.runId)) ?? existing;
  }

  const person =
    (await findOffboardingReviewPerson({ prisma, userId, email, roster: input.roster })) ??
    ({
      notes: input.notes ?? null,
      source: input.source ?? null,
      conclusion: input.conclusion ?? null,
    } satisfies Pick<OffboardingReviewPerson, "notes" | "source" | "conclusion">);

  const displayName =
    input.displayName?.trim() ||
    ("matchedDisplayName" in person && person.matchedDisplayName) ||
    ("csvName" in person && person.csvName) ||
    email ||
    userId;

  const relevantTaskIds =
    input.relevantTaskIds ??
    ("relevantTaskIds" in person ? person.relevantTaskIds : undefined);

  const run: OffboardingInvestigateRun = {
    runId: newInvestigateRunId(),
    userKey,
    userId,
    email,
    displayName,
    relevantTaskIds: relevantTaskIds ?? [],
    status: "running",
    steps: initialSteps(buildOffboardingInvestigateSteps(person, input.roster ?? "task_writers")),
    startedAtIso: new Date().toISOString(),
    finishedAtIso: null,
    error: null,
  };

  await resolveFleetCookieForRequest();
  await saveOffboardingInvestigateRun(run);
  scheduleOffboardingInvestigateRunExecution(prisma, run.runId);

  return run;
}

export async function getOffboardingInvestigateRun(
  prisma: PrismaClient,
  input: {
    runId?: string | null;
    userId?: string | null;
    email?: string | null;
  },
): Promise<OffboardingInvestigateRun | null> {
  await ensureStuckOffboardingInvestigateRunsResumed(prisma);

  if (input.runId?.trim()) {
    return loadOffboardingInvestigateRun(input.runId.trim());
  }
  const userKey = offboardingSnapshotKey(
    input.userId?.trim() ?? null,
    input.email?.trim().toLowerCase() ?? null,
  );
  if (!userKey) return null;
  const active = await loadActiveOffboardingInvestigateRunForUser(userKey);
  if (active) return active;
  return null;
}
