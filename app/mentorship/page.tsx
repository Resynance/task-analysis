import Link from "next/link";
import { MentorshipCrossPodPanel } from "@/components/mentorship-cross-pod-panel";
import { MentorshipDeletePodButton } from "@/components/mentorship-delete-pod-button";
import { MentorshipFleetDataSyncPanel } from "@/components/mentorship-fleet-data-sync-panel";
import { MentorshipNewPodModal } from "@/components/mentorship-new-pod-modal";
import { MentorshipResolveFleetProfilesButton } from "@/components/mentorship-resolve-fleet-profiles-button";
import { MentorshipSlackRefreshButton } from "@/components/mentorship-slack-refresh-button";
import { MentorshipSlackRefreshPanel } from "@/components/mentorship-slack-refresh-panel";
import { loadCrossPodAnalysisSavedPayload } from "@/lib/mentorship-cross-pod-load";
import { loadMentorshipProgramFleetSyncTargets } from "@/lib/mentorship-program-fleet-sync-load";
import {
  loadAllMentorshipMemberUserKeys,
  mentorshipDisplayNamePreviewWithoutFleetResolve,
} from "@/lib/mentorship-fleet-display-names";
import { prisma } from "@/lib/prisma";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mentorship",
};

export default async function MentorshipPage({
  searchParams,
}: {
  searchParams: Promise<{ crossPodError?: string }>;
}) {
  const sp = await searchParams;
  const crossPodError =
    typeof sp.crossPodError === "string" && sp.crossPodError.trim()
      ? sp.crossPodError.trim()
      : null;

  const [pods, crossPodRow, programFleetSyncTargets, memberUserKeys] =
    await Promise.all([
    prisma.mentorshipPod.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        _count: { select: { members: true } },
      },
    }),
    prisma.mentorshipCrossPodAnalysis.findUnique({
      where: { id: "latest" },
    }),
    loadMentorshipProgramFleetSyncTargets(prisma),
    loadAllMentorshipMemberUserKeys(prisma),
  ]);

  const { needingResolutionCount } =
    await mentorshipDisplayNamePreviewWithoutFleetResolve(prisma, memberUserKeys);

  const crossPodPayload = crossPodRow
    ? loadCrossPodAnalysisSavedPayload(crossPodRow.reportJson)
    : null;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-10 px-5 py-14">
      <header className="flex flex-wrap items-start justify-between gap-6 border-b border-zinc-800/80 pb-8">
        <div className="min-w-0 flex-1">
          <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
            Coaching
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
            Mentorship
          </h1>
          <p className="mt-3 max-w-2xl text-lg leading-relaxed text-zinc-400">
            Organize mentors and mentees into pods. Open a pod to see mentee-level prompt and
            feedback activity drawn from the same user keys as the Users directory.
          </p>
        </div>
        <div className="shrink-0 pt-1">
          <div className="flex items-center gap-2">
            <MentorshipResolveFleetProfilesButton
              needingResolutionCount={needingResolutionCount}
            />
            <a
              href="/api/mentorship/pods/summaries-zip"
              className="inline-flex items-center rounded-lg border border-zinc-700 bg-zinc-900/50 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800/70"
            >
              Download pod PDF reports (.zip)
            </a>
            <MentorshipSlackRefreshButton />
            <MentorshipNewPodModal />
          </div>
        </div>
      </header>

      <section>
        <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500">
          Your pods
        </h2>
        {pods.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-500">
            No pods yet — use <span className="text-zinc-400">New pod</span> to create one.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {pods.map((pod) => (
              <li
                key={pod.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-800/90 bg-zinc-900/35 px-4 py-4"
              >
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/mentorship/${pod.id}`}
                    className="font-[family-name:var(--font-display)] text-lg font-semibold text-zinc-100 transition hover:text-amber-200/90"
                  >
                    {pod.name}
                  </Link>
                  {pod.description ? (
                    <p className="mt-1 text-sm text-zinc-500">{pod.description}</p>
                  ) : null}
                  <p className="mt-2 text-xs text-zinc-600">
                    {pod._count.members} member{pod._count.members === 1 ? "" : "s"}
                  </p>
                </div>
                <MentorshipDeletePodButton
                  podId={pod.id}
                  podName={pod.name}
                  memberCount={pod._count.members}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {pods.length > 0 ? (
        <MentorshipFleetDataSyncPanel
          targets={programFleetSyncTargets}
          title="Fleet data sync (all pods)"
          subtitle="Optional — pull tasks and QA feedback from Fleet for every member across all pods"
          buttonLabel="Sync tasks & feedback for all pods"
          runningLabel="Syncing all pod members…"
          showPodNames
        />
      ) : null}

      <MentorshipSlackRefreshPanel />

      <MentorshipCrossPodPanel
        hasPods={pods.length > 0}
        crossPodError={crossPodError}
        initialSavedPayload={crossPodPayload}
        initialSavedRowUpdatedAtIso={crossPodRow?.updatedAt.toISOString() ?? null}
      />
    </div>
  );
}
