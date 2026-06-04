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

export default async function OffboardingReviewClearedPage() {
  const data = await loadOffboardingReviewDashboard(prisma, { roster: "task_writers" });
  const slackArchiveStatus = loadOffboardingReviewSlackArchiveStatus();
  const { active, boot, cleared } = partitionOffboardingReviewUsers(data.users);
  const dashboardCounts = offboardingReviewDashboardCounts(data.users);
  const allExistingUserIds = data.users
    .map((user) => user.userId)
    .filter((id): id is string => Boolean(id));

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          Special projects / Offboarding review / Cleared
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Cleared Users
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Users marked as cleared are tracked separately from the active offboarding review
          queue. Change a user&apos;s status to move them back to the main dashboard.
        </p>
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link
            href="/special-projects/offboarding-review"
            className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
          >
            ← Active task writers review
          </Link>
          <Link
            href="/special-projects/offboarding-review/qa"
            className="text-violet-200/90 underline-offset-4 hover:text-violet-100 hover:underline"
          >
            QA feedback dashboard
          </Link>
        </p>
      </header>

      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full border border-zinc-800 bg-zinc-950/60 px-3 py-1 text-xs text-zinc-300">
            {cleared.length} cleared user{cleared.length === 1 ? "" : "s"} · {active.length}{" "}
            active
            {boot.length > 0 ? ` · ${boot.length} boot` : ""}
          </span>
        </div>
      </section>

      <OffboardingReviewDashboard
        initialUsers={cleared}
        initialSlackArchiveStatus={slackArchiveStatus}
        dashboardMode="cleared"
        dashboardVariant="task_writers"
        allExistingUserIds={allExistingUserIds}
        dashboardCounts={dashboardCounts}
      />
    </div>
  );
}
