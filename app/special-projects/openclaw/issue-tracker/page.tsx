import { OpenclawIssueTrackerPanel } from "@/components/openclaw-issue-tracker-panel";
import { SpecialProjectsSubnav } from "@/components/special-projects-subnav";
import { defaultOpenclawIssueTrackerArchivePathForUi } from "@/lib/openclaw-issue-tracker-run";
import { enrichOpenclawIssueTrackerReport } from "@/lib/openclaw-issue-tracker-resolve-names";
import { parseOpenclawIssueTrackerRunReport } from "@/lib/openclaw-issue-tracker-saved";
import { getSpecialProjectUiLabels } from "@/lib/special-project-labels";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function OpenclawIssueTrackerPage() {
  const sp = getSpecialProjectUiLabels();
  const latest = await prisma.openclawIssueTrackerRun.findFirst({
    orderBy: { createdAt: "desc" },
  });
  const parsed = latest
    ? parseOpenclawIssueTrackerRunReport(latest.reportJson)
    : null;
  const report = parsed ? enrichOpenclawIssueTrackerReport(parsed) : null;

  return (
    <>
      <SpecialProjectsSubnav active="openclaw-issue-tracker" />
      <div className="mx-auto flex max-w-5xl flex-col gap-10 px-5 py-10">
        <header className="border-b border-zinc-800/80 pb-8">
          <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
            {sp.projectsEyebrowLabel}
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-zinc-50">
            Issue tracker
          </h1>
          <p className="mt-3 max-w-3xl text-zinc-400">
            Tracks reported problems from{" "}
            <code className="rounded bg-zinc-900 px-1.5 py-0.5 text-zinc-300">
              #openclaw-task-writing-sprint
            </code>
            . Each run refreshes Slack (incremental after the first), then uses the
            configured LLM to build and update an issue list with current status.
          </p>
        </header>

        <OpenclawIssueTrackerPanel
          initialReport={report}
          initialRunId={latest?.id ?? null}
          initialRunAtIso={latest?.createdAt.toISOString() ?? null}
          archivePathDisplay={defaultOpenclawIssueTrackerArchivePathForUi()}
        />
      </div>
    </>
  );
}
