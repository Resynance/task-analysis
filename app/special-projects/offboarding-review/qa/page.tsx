import Link from "next/link";
import { OffboardingReviewDashboard } from "@/components/offboarding-review-dashboard";
import { loadOffboardingReviewDashboard } from "@/lib/offboarding-review";
import { loadOffboardingReviewSlackArchiveStatus } from "@/lib/offboarding-review-slackdump";
import {
  offboardingReviewDashboardCounts,
  partitionOffboardingReviewUsers,
} from "@/lib/offboarding-review-workflow-status";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function OffboardingReviewQaPage() {
  const data = await loadOffboardingReviewDashboard(prisma, { roster: "qa_feedback" });
  const slackArchiveStatus = loadOffboardingReviewSlackArchiveStatus();
  const { active, boot, cleared } = partitionOffboardingReviewUsers(data.users);
  const dashboardCounts = offboardingReviewDashboardCounts(data.users);
  const matchedUsers = active.filter((user) => user.userId).length;
  const manualUsers = active.filter((user) => user.addedManually).length;
  const allExistingUserIds = data.users
    .map((user) => user.userId)
    .filter((id): id is string => Boolean(id));

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          Special projects / Offboarding review / QA feedback
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Offboarding — QA Feedback
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Separate roster from task writers — seeded from{" "}
          <code className="text-zinc-500">projects/offboarding-review/qa-flagged-reviewers.csv</code>{" "}
          (or <code className="text-zinc-500">TASK_ANALYSIS_OFFBOARDING_QA_REVIEW_CSV</code>).
          Fetch the feedback each person provided on others&apos; tasks from Fleet, ingest into
          the local library, and track status per user.
        </p>
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link
            href="/special-projects/offboarding-review"
            className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
          >
            ← Task writers dashboard
          </Link>
          <Link
            href="/special-projects"
            className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
          >
            All special projects
          </Link>
        </p>
      </header>

      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              data.csvExists
                ? "border-emerald-800/60 bg-emerald-950/35 text-emerald-200/90"
                : "border-amber-900/60 bg-amber-950/30 text-amber-200/90"
            }`}
          >
            {data.csvExists ? "CSV found" : "CSV missing"}
          </span>
          <span className="rounded-full border border-zinc-800 bg-zinc-950/60 px-3 py-1 text-xs text-zinc-300">
            {active.length} active users · {matchedUsers} matched to Fleet IDs
            {manualUsers > 0 ? ` · ${manualUsers} added manually` : ""}
            {boot.length > 0 ? ` · ${boot.length} boot` : ""}
            {cleared.length > 0 ? ` · ${cleared.length} cleared` : ""}
          </span>
        </div>
        <p className="mt-3 font-[family-name:var(--font-mono)] text-xs text-zinc-500">
          Source CSV: {data.csvPath}
        </p>
      </section>

      <OffboardingReviewDashboard
        initialUsers={active}
        initialSlackArchiveStatus={slackArchiveStatus}
        dashboardMode="active"
        dashboardVariant="qa_feedback"
        allExistingUserIds={allExistingUserIds}
        dashboardCounts={dashboardCounts}
      />
    </div>
  );
}
