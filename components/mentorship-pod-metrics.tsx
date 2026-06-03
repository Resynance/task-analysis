"use client";

import Link from "next/link";
import { useState } from "react";
import type {
  MenteePodMetricRow,
  PodMenteeMetricsSnapshot,
} from "@/lib/mentorship-metrics";
import { MentorshipPodLifecycleBadges } from "@/components/mentorship-pod-lifecycle-badges";
import { encodeUserKeyForPath } from "@/lib/users-directory-keys";

function formatQaRejection(
  rate: number | null,
  feedbackCount: number,
): string {
  if (feedbackCount === 0) return "—";
  if (rate == null) return "—";
  return `${rate}%`;
}

function MetricsPanel(props: {
  row: Pick<
    MenteePodMetricRow,
    "promptCount" | "feedbackCount" | "qaRejectionRatePercent"
  >;
  emphasize?: boolean;
}) {
  const { row, emphasize } = props;
  const mono = emphasize
    ? "font-[family-name:var(--font-mono)] tabular-nums text-zinc-200"
    : "font-[family-name:var(--font-mono)] tabular-nums text-zinc-300";

  return (
    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-3 sm:p-4">
      <dl className="grid grid-cols-3 gap-3 text-sm">
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
            Tasks
          </dt>
          <dd className={`mt-1 ${mono}`}>{row.promptCount.toLocaleString()}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
            Feedback
          </dt>
          <dd className={`mt-1 ${mono}`}>{row.feedbackCount.toLocaleString()}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
            Feedback rejected
          </dt>
          <dd className={`mt-1 ${mono}`}>
            {formatQaRejection(row.qaRejectionRatePercent, row.feedbackCount)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function stopSummaryToggle(e: React.SyntheticEvent) {
  e.stopPropagation();
}

function MenteeMetricsCollapsible(props: {
  m: MenteePodMetricRow;
  defaultOpen: boolean;
}) {
  const { m, defaultOpen } = props;
  const [open, setOpen] = useState(defaultOpen);

  return (
    <details
      className="group border-b border-zinc-800/80 last:border-b-0 open:bg-zinc-950/25"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer list-none px-4 py-3 sm:px-5 sm:py-4 [&::-webkit-details-marker]:hidden">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span
            className="inline-block shrink-0 text-zinc-500 transition-transform duration-200 select-none group-open:rotate-90"
            aria-hidden
          >
            ▸
          </span>
          <Link
            href={`/users/${encodeUserKeyForPath(m.userKey)}`}
            className="min-w-0 text-base font-medium text-amber-200/90 underline-offset-2 hover:text-amber-100 hover:underline sm:text-lg"
            onClick={stopSummaryToggle}
            onPointerDown={stopSummaryToggle}
          >
            {m.label}
          </Link>
          <span className="min-w-0 truncate font-[family-name:var(--font-mono)] text-[11px] text-zinc-600">
            {m.userKey}
          </span>
          <span className="ml-auto shrink-0 rounded-md border border-zinc-800/80 bg-zinc-900/50 px-2 py-0.5 text-[11px] text-zinc-500 tabular-nums">
            {m.promptCount.toLocaleString()} tasks · {m.feedbackCount.toLocaleString()}{" "}
            feedback
            {m.feedbackCount > 0 && m.qaRejectionRatePercent != null
              ? ` · ${m.qaRejectionRatePercent}% feedback rejected`
              : ""}
          </span>
        </div>
      </summary>

      <div className="border-t border-zinc-800/40 px-4 pb-4 sm:px-5">
        <div className="pt-4 space-y-4">
          <MetricsPanel row={m} />
          <div>
            <h4 className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
              Task lifecycle
            </h4>
            <div className="mt-2">
              <MentorshipPodLifecycleBadges
                counts={m.lifecycleCounts}
                emptyLabel="No tasks in this window."
              />
            </div>
          </div>
        </div>
      </div>
    </details>
  );
}

export function MentorshipPodMetrics(props: { snapshot: PodMenteeMetricsSnapshot }) {
  const { mentees, totals } = props.snapshot;

  if (mentees.length === 0) {
    return (
      <p className="rounded-xl border border-zinc-800/90 bg-zinc-950/40 px-4 py-6 text-center text-sm text-zinc-500">
        Add mentees to this pod to see aggregated tasks and QA feedback they created as reviewers.
      </p>
    );
  }

  const defaultOpenIndexCutoff = mentees.length > 6 ? 4 : mentees.length;

  return (
    <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/50">
      <div className="flex flex-col">
        {mentees.map((m, index) => (
          <MenteeMetricsCollapsible
            key={m.userKey}
            m={m}
            defaultOpen={index < defaultOpenIndexCutoff}
          />
        ))}

        <article className="border-t border-zinc-800/80 bg-zinc-900/35 p-4 sm:p-5">
          <h3 className="text-sm font-medium text-zinc-300">Pod total</h3>
          <div className="mt-4">
            <MetricsPanel
              emphasize
              row={{
                promptCount: totals.promptCount,
                feedbackCount: totals.feedbackCount,
                qaRejectionRatePercent: totals.qaRejectionRatePercent,
              }}
            />
          </div>
          <div className="mt-4">
            <h4 className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
              Task lifecycle
            </h4>
            <div className="mt-2">
              <MentorshipPodLifecycleBadges counts={totals.lifecycleCounts} />
            </div>
          </div>
        </article>
      </div>

      <p className="border-t border-zinc-800/80 px-4 py-3 text-xs leading-relaxed text-zinc-600 sm:px-5">
        Tasks match the task author on import metadata. Feedback counts are QA records the mentee
        created as reviewer (<code className="text-zinc-500">createdBy*</code> on import), not QA
        received on their own tasks. Feedback rejected % is rejected ÷ (approved + rejected) among
        those reviews (not task lifecycle or discard).
      </p>
    </div>
  );
}
