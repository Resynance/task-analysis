import type {
  OffboardingInvestigateRun,
  OffboardingInvestigateStep,
} from "@/lib/offboarding-review-investigate-run-types";

function finishedStepCount(steps: OffboardingInvestigateStep[]): number {
  return steps.filter(
    (step) =>
      step.status === "succeeded" ||
      step.status === "failed" ||
      step.status === "skipped",
  ).length;
}

export function investigateRunCurrentStep(
  run: OffboardingInvestigateRun,
): OffboardingInvestigateStep | null {
  return (
    run.steps.find((step) => step.status === "running") ??
    run.steps.find((step) => step.status === "pending") ??
    null
  );
}

export function investigateRunSummaryLabel(run: OffboardingInvestigateRun): string {
  const total = run.steps.length;
  const done = finishedStepCount(run.steps);
  const current = investigateRunCurrentStep(run);

  if (run.status === "succeeded") {
    return `Done · ${total} step${total === 1 ? "" : "s"}`;
  }
  if (run.status === "failed") {
    return current?.error
      ? `Failed · ${current.label}`
      : run.error
        ? `Failed · ${run.error}`
        : "Failed";
  }
  if (current?.status === "running") {
    return `${done + 1}/${total} · ${current.label}`;
  }
  if (done > 0) {
    return `${done}/${total} · Starting…`;
  }
  return `Starting · ${total} step${total === 1 ? "" : "s"}`;
}
