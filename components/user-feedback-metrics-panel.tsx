import type { UserFeedbackMetricsSnapshot } from "@/lib/user-feedback-metrics";

function formatQaRejection(
  rate: number | null,
  classifiedCount: number,
): string {
  if (classifiedCount === 0) return "—";
  if (rate == null) return "—";
  return `${rate}%`;
}

function MetricCell(props: {
  label: string;
  value: string;
  hint?: string;
}) {
  const { label, value, hint } = props;
  return (
    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-3 sm:p-4">
      <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
        {label}
      </p>
      <p className="mt-1 font-[family-name:var(--font-mono)] text-2xl font-semibold tabular-nums text-zinc-100">
        {value}
      </p>
      {hint ? (
        <p className="mt-1 text-xs text-zinc-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function UserFeedbackMetricsPanel(props: {
  metrics: UserFeedbackMetricsSnapshot;
  scopeNote?: string;
}) {
  const { metrics, scopeNote } = props;

  if (metrics.reviewCount === 0) return null;

  const classified = metrics.qaApproved + metrics.qaRejected;

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/35 p-5 sm:p-6">
      <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-zinc-50">
          Feedback metrics
        </h2>
        {scopeNote ? (
          <p className="text-xs text-zinc-500">{scopeNote}</p>
        ) : null}
      </div>
      <div className="flex flex-col gap-4">
        <p className="text-xs leading-relaxed text-zinc-500">
          QA outcomes on feedback records this user created (
          <code className="text-zinc-400">createdBy*</code> on import). Does not include QA
          reviews received on their own tasks.
        </p>
        <dl className="grid gap-3 sm:grid-cols-3">
          <MetricCell
            label="Feedback created"
            value={metrics.reviewCount.toLocaleString()}
            hint={
              metrics.qaUnknown > 0
                ? `${metrics.qaUnknown} without approve/reject outcome`
                : undefined
            }
          />
          <MetricCell
            label="Classified"
            value={classified.toLocaleString()}
            hint={
              classified > 0
                ? `${metrics.qaApproved} approved · ${metrics.qaRejected} rejected`
                : undefined
            }
          />
          <MetricCell
            label="Rejection share"
            value={formatQaRejection(metrics.qaRejectionPercent, classified)}
            hint={
              classified > 0
                ? "Rejected ÷ (approved + rejected) among their reviews"
                : undefined
            }
          />
        </dl>
      </div>
    </section>
  );
}
