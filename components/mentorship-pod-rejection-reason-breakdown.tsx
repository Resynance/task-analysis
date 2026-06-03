import type { PodRejectionReasonBreakdown } from "@/lib/mentorship-pod-rejection-reasons";

function BreakdownTable(props: { breakdown: PodRejectionReasonBreakdown }) {
  const { breakdown } = props;

  if (breakdown.rejectedFeedbackCount === 0) {
    return (
      <p className="mt-2 text-sm text-zinc-500">
        No rejected QA feedback created by mentees in this window.
      </p>
    );
  }

  return (
    <div className="mt-3">
      <p className="text-xs text-zinc-500">
        {breakdown.rejectedFeedbackCount} rejected feedback response
        {breakdown.rejectedFeedbackCount === 1 ? "" : "s"}
        {breakdown.withoutReasonCount > 0
          ? ` · ${breakdown.withoutReasonCount} without a recorded reason`
          : null}
      </p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {(breakdown.groupedReasons.length > 0 ? breakdown.groupedReasons : breakdown.reasons).map((row) => (
          <li
            key={row.reason}
            className="flex items-baseline justify-between gap-4 rounded-lg border border-zinc-800/70 bg-zinc-950/50 px-3 py-2"
          >
            <span className="text-sm text-zinc-300">{row.reason}</span>
            <span className="shrink-0 font-[family-name:var(--font-mono)] text-sm tabular-nums text-zinc-400">
              {row.count.toLocaleString()}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MentorshipPodRejectionReasonBreakdown(props: {
  allTime: PodRejectionReasonBreakdown;
  last30Days: PodRejectionReasonBreakdown;
}) {
  const { allTime, last30Days } = props;
  const hasAny =
    allTime.rejectedFeedbackCount > 0 || last30Days.rejectedFeedbackCount > 0;

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/35 p-5">
      <p className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
        QA rejection reasons
      </p>
      <p className="mt-1 max-w-2xl text-sm text-zinc-400">
        Rejection reasons on QA feedback created by pod mentees as reviewers (from ingested feedback
        CSV). Multi-reason labels are split into individual reasons. Use this to see what they
        struggle with most when reviewing — not QA on their own tasks, task lifecycle, or discard.
      </p>
      {!hasAny ? (
        <p className="mt-4 text-sm text-zinc-500">
          No rejected QA feedback from mentees yet. Import feedback with{" "}
          <code className="text-zinc-400">rejection_reason_label</code> populated.
        </p>
      ) : (
        <div className="mt-6 grid gap-8 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-medium text-zinc-200">{allTime.windowLabel}</h3>
            <BreakdownTable breakdown={allTime} />
          </div>
          <div>
            <h3 className="text-sm font-medium text-zinc-200">{last30Days.windowLabel}</h3>
            <BreakdownTable breakdown={last30Days} />
          </div>
        </div>
      )}
    </section>
  );
}
