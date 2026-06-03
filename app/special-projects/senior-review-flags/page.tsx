import Link from "next/link";
import { SeniorReviewFlagsDashboard } from "@/components/senior-review-flags-dashboard";
import { loadOffboardingReviewDashboard } from "@/lib/offboarding-review";
import { getSeniorReviewFlagsDashboard } from "@/lib/senior-review-flags";
import { seniorReviewFlagsSummary } from "@/lib/senior-review-flags-shared";
import type { SeniorReviewFlagsOffboardingPresence } from "@/lib/senior-review-flags-types";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

async function loadOffboardingPresenceFromDashboard(): Promise<SeniorReviewFlagsOffboardingPresence> {
  const dashboard = await loadOffboardingReviewDashboard(prisma);
  return {
    userIds: [
      ...new Set(
        dashboard.users
          .map((user) => user.userId?.trim())
          .filter((id): id is string => Boolean(id)),
      ),
    ],
    emails: [
      ...new Set(
        dashboard.users
          .map((user) => user.csvEmail?.trim().toLowerCase())
          .filter((email): email is string => Boolean(email)),
      ),
    ],
  };
}

export default async function SeniorReviewFlagsPage() {
  const snapshot = getSeniorReviewFlagsDashboard();

  if (!snapshot) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-5 py-14">
        <header className="border-b border-zinc-800/80 pb-8">
          <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
            Special projects
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
            Senior Review Flags
          </h1>
        </header>
        <p className="text-zinc-400">
          No snapshot found at{" "}
          <code className="text-zinc-500">projects/senior-review-flags/snapshot.json</code>.
          Seed from the HAR capture or use Refresh with a Fleet cookie once the file exists.
        </p>
        <Link
          href="/special-projects"
          className="text-sm text-amber-200/90 underline-offset-4 hover:underline"
        >
          ← All special projects
        </Link>
      </div>
    );
  }

  const summary = seniorReviewFlagsSummary(snapshot);
  const offboardingPresence = await loadOffboardingPresenceFromDashboard();

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          Special projects / Senior review
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Senior Review Flags
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          QA flags from Fleet senior review ({summary.pending} pending, {summary.confirmed}{" "}
          confirmed, {summary.dismissed} dismissed). Use Refresh to pull the latest from
          Fleet with your session cookie.
        </p>
        <p className="mt-3 text-sm">
          <Link
            href="/special-projects"
            className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
          >
            ← All special projects
          </Link>
        </p>
      </header>

      <SeniorReviewFlagsDashboard
        initialSnapshot={snapshot}
        offboardingPresence={offboardingPresence}
      />
    </div>
  );
}
