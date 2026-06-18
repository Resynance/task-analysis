import Link from "next/link";
import { CoreTeamApplicationsDashboard } from "@/components/core-team-applications-dashboard";
import { loadCoreTeamApplicationsDashboard } from "@/lib/core-team-applications";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Core team applications",
};

export default async function CoreTeamApplicationsPage() {
  const data = await loadCoreTeamApplicationsDashboard();

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          <Link
            href="/special-projects"
            className="text-zinc-500 transition hover:text-amber-200/90"
          >
            Special projects
          </Link>
          <span className="mx-2 text-zinc-700">/</span>
          <span>Core team applications</span>
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Core team applications
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Add applicants by name or email, pull Fleet task and QA feedback counts (same Supabase
          paths as offboarding review), and review Slack message and thread-reply activity in
          designer channels plus any mentorship pod channels they belong to.
        </p>
        <p className="mt-4">
          <Link
            href="/special-projects/core-team-applications/slack-analysis"
            className="inline-flex items-center rounded-lg border border-emerald-800/60 bg-emerald-950/25 px-3 py-1.5 text-sm text-emerald-100/90 transition hover:border-emerald-700/70 hover:bg-emerald-950/40"
          >
            Slack analysis — all users by channel activity
          </Link>
        </p>
      </header>

      <CoreTeamApplicationsDashboard initialData={data} />
    </div>
  );
}
