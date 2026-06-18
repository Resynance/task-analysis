import Link from "next/link";
import { getPmgptFailureRootRelative } from "@/lib/repo-paths";
import { getSpecialProjectUiLabels } from "@/lib/special-project-labels";

export default function SpecialProjectsHomePage() {
  const sp = getSpecialProjectUiLabels();
  const pmRoot = getPmgptFailureRootRelative();
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          {sp.projectsEyebrowLabel}
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          {sp.projectsPageTitle}
        </h1>
        <p className="mt-3 text-zinc-400">{sp.projectsPageSubtitle}</p>
      </header>

      <section className="grid gap-4 md:grid-cols-2">
        <Link
          href="/special-projects/openclaw"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-amber-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">
            {sp.traceProjectDisplayName}
          </h2>
          <p className="mt-2 text-sm text-zinc-400">{sp.traceProjectHubDescription}</p>
        </Link>

        <Link
          href="/special-projects/pmgpt-failure-analysis"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-amber-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">
            {sp.transcriptFailureDisplayName}
          </h2>
          <p className="mt-2 text-sm text-zinc-400">
            {sp.transcriptFailureHubDescription}{" "}
            <code className="text-zinc-500">{pmRoot}</code>.
          </p>
        </Link>

        <Link
          href="/special-projects/recent-onboards"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-amber-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">
            Recent onboard task quality
          </h2>
          <p className="mt-2 text-sm text-zinc-400">
            Cross-reference a local CSV of onboard emails with imported task authorship and
            prompt quality scores.
          </p>
        </Link>

        <Link
          href="/special-projects/user-task-authenticity"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-amber-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">
            User task authenticity review
          </h2>
          <p className="mt-2 text-sm text-zinc-400">
            Review a local JSON of one user&apos;s tasks for AI-generated, templated,
            similar, or translation-like signals before submission.
          </p>
        </Link>

        <Link
          href="/special-projects/similarity-check"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-amber-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">Prompt similarity check</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Compare prompt bodies within a project and environment—across all authors or
            within each writer—to surface near-duplicates.
          </p>
        </Link>

        <Link
          href="/special-projects/ai-detection"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-amber-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">AI detection</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Review production tasks from the past 7 days in a selected project and environment
            for potential AI-generated prompt text using LLM analysis.
          </p>
        </Link>

        <Link
          href="/special-projects/task-user-story-alignment"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-amber-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">Task vs user story alignment</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Compare production task prompts to their user-story scenarios and flag tasks that do
            not align.
          </p>
        </Link>

        <Link
          href="/special-projects/graded-assessments"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-amber-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">Graded assessments</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Import a local JSON export of Fleet grading list rows (writers, scores, links) from
            the CLI script.
          </p>
        </Link>

        <Link
          href="/special-projects/weekly-slack-summary"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-amber-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">Weekly Slack summary</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Summarize the past week in designer and QA Slack channels from a slackdump archive,
            with optional refresh from Slack before each run.
          </p>
        </Link>

        <Link
          href="/special-projects/discarded-task-writers"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-rose-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">Discarded task writers</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Writers with 2+ discarded tasks in the past 7 days for a selected project, across all
            environments.
          </p>
        </Link>

        <Link
          href="/special-projects/writer-quality-analysis"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-amber-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">
            Writer Quality and Analysis
          </h2>
          <p className="mt-2 text-sm text-zinc-400">
            Flagged writers from #writer-quality-alerts (past 7 days) with their imported tasks
            from the same window.
          </p>
        </Link>

        <Link
          href="/special-projects/core-team-applications"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-emerald-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">Core team applications</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Review applicants for the core team — add by name or email, then pull Fleet task and
            feedback counts before deeper analysis.
          </p>
        </Link>

        <Link
          href="/special-projects/core-team-applications/slack-analysis"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-emerald-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">Core team Slack analysis</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Rank Slack activity across designer channels using the same archive as core team
            applications — message and response totals per user.
          </p>
        </Link>

        <Link
          href="/special-projects/offboarding-review"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-amber-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">Offboarding — Task Writers</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Authenticity, similarity, and templating checks on tasks flagged writers authored.
          </p>
        </Link>

        <Link
          href="/special-projects/offboarding-review/qa"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-violet-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">Offboarding — QA Feedback</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Fetch and ingest QA feedback each flagged reviewer provided on others&apos; tasks.
          </p>
        </Link>

        <Link
          href="/special-projects/senior-review-flags"
          className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 transition hover:border-amber-700/70"
        >
          <h2 className="text-lg font-semibold text-zinc-100">Senior Review Flags</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Browse Fleet QA task flags (pending, confirmed, dismissed) from senior review.
            Refresh with an updated session cookie to sync live data.
          </p>
        </Link>
      </section>
    </div>
  );
}
