import type {
  OffboardingInvestigateRun,
  OffboardingInvestigateStepStatus,
} from "@/lib/offboarding-review-investigate-run-types";
import { investigateRunSummaryLabel } from "@/lib/offboarding-review-investigate-run-display";

type Props = {
  run: OffboardingInvestigateRun;
  compact?: boolean;
};

function stepStatusClass(status: OffboardingInvestigateStepStatus): string {
  if (status === "running") return "text-amber-200";
  if (status === "succeeded") return "text-emerald-300/90";
  if (status === "failed") return "text-rose-300";
  if (status === "skipped") return "text-zinc-500";
  return "text-zinc-500";
}

function stepStatusSymbol(status: OffboardingInvestigateStepStatus): string {
  if (status === "running") return "…";
  if (status === "succeeded") return "✓";
  if (status === "failed") return "✗";
  if (status === "skipped") return "–";
  return "○";
}

export function OffboardingReviewInvestigateProgress({ run, compact = false }: Props) {
  if (compact) {
    return (
      <p className="text-[11px] leading-snug text-amber-200/90">
        {investigateRunSummaryLabel(run)}
      </p>
    );
  }

  return (
    <div className="mt-1.5 max-w-[14rem] space-y-1">
      <p className="text-[11px] font-medium text-amber-200/90">
        {investigateRunSummaryLabel(run)}
      </p>
      <ul className="space-y-0.5">
        {run.steps.map((step) => (
          <li
            key={step.id}
            className={`flex items-start gap-1.5 text-[11px] leading-snug ${stepStatusClass(step.status)}`}
          >
            <span className="mt-px w-3 shrink-0 font-[family-name:var(--font-mono)] text-[10px]">
              {stepStatusSymbol(step.status)}
            </span>
            <span className="min-w-0">
              {step.label}
              {step.status === "failed" && step.error ? (
                <span className="block text-rose-200/90">{step.error}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
