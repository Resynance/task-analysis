import Link from "next/link";
import { notFound } from "next/navigation";
import { MentorshipAddMemberModal } from "@/components/mentorship-add-member-modal";
import { MentorshipDeletePodButton } from "@/components/mentorship-delete-pod-button";
import { MentorshipConfigurePodModal } from "@/components/mentorship-configure-pod-modal";
import { MentorshipPodFleetDataSync } from "@/components/mentorship-pod-fleet-data-sync";
import { MentorshipPodMembersBoard } from "@/components/mentorship-pod-members-board";
import { MentorshipPodPdfExport } from "@/components/mentorship-pod-pdf-export";
import { MentorshipPodMetrics } from "@/components/mentorship-pod-metrics";
import { MentorshipPodSlackEngagement } from "@/components/mentorship-pod-slack-engagement";
import { MentorshipPodCoachingPanel } from "@/components/mentorship-pod-coaching-panel";
import { MentorshipPodRejectionReasonBreakdown } from "@/components/mentorship-pod-rejection-reason-breakdown";
import { MentorshipPodTrendCharts } from "@/components/mentorship-pod-trend-charts";
import { loadPodCoachingSavedPayload } from "@/lib/mentorship-pod-coaching-load";
import { loadPodSlackEngagement } from "@/lib/mentorship-slack-engagement";
import { PodMemberRole } from "@/generated/prisma/enums";
import {
  computePodDailyTrendSeriesFromBundle,
} from "@/lib/mentorship-pod-trends";
import {
  computePodMenteeMetricsFromBundle,
  loadPodMenteeActivityBundle,
} from "@/lib/mentorship-metrics";
import { computePodRejectionReasonBreakdowns } from "@/lib/mentorship-pod-rejection-reasons";
import {
  buildPodMemberJoinLookup,
  enrichPodMemberCardsWithJoinDates,
} from "@/lib/mentorship-pod-member-join";
import { resolveFleetCookieForRequest } from "@/lib/fleet-session-api";
import { buildMentorshipPodFleetSyncMembers } from "@/lib/mentorship-pod-fleet-sync";
import {
  loadMentorshipNameByUserId,
} from "@/lib/mentorship-fleet-display-names";
import { getMentorshipSettings } from "@/lib/mentorship-settings";
import { prisma } from "@/lib/prisma";
import {
  buildUserDirectory,
  getDisplayNameForUserKey,
} from "@/lib/users-directory";
import { loadUserLookupProfiles } from "@/lib/users-lookup";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ podId: string }>;
}): Promise<Metadata> {
  const { podId } = await params;
  const pod = await prisma.mentorshipPod.findUnique({
    where: { id: podId },
    select: { name: true },
  });
  return {
    title: pod ? `Mentorship · ${pod.name}` : "Mentorship · Pod",
  };
}

export default async function MentorshipPodPage({
  params,
  searchParams,
}: {
  params: Promise<{ podId: string }>;
  searchParams: Promise<{ coachingError?: string }>;
}) {
  const { podId } = await params;
  const sp = await searchParams;
  const coachingError =
    typeof sp.coachingError === "string" && sp.coachingError.trim()
      ? sp.coachingError.trim()
      : null;

  const pod = await prisma.mentorshipPod.findUnique({
    where: { id: podId },
    include: {
      members: {
        orderBy: [{ role: "asc" }, { userKey: "asc" }],
      },
      coachingInsight: true,
    },
  });

  if (!pod) notFound();

  const mentorshipSettings = await getMentorshipSettings(prisma);
  let fleetCookie: string | null = null;
  if (mentorshipSettings.autoResolveFleetDisplayNames) {
    try {
      fleetCookie = await resolveFleetCookieForRequest();
    } catch {
      fleetCookie = null;
    }
  }

  const memberUserKeys = pod.members.map((member) => member.userKey);
  const nameByUserId = await loadMentorshipNameByUserId(prisma, {
    userKeys: memberUserKeys,
    cookie: fleetCookie,
  });
  const directory = await buildUserDirectory(prisma, nameByUserId);

  const mentees = pod.members.filter((m) => m.role === PodMemberRole.MENTEE);

  const menteeKeys = mentees.map((m) => m.userKey);
  const bundle =
    menteeKeys.length > 0
      ? await loadPodMenteeActivityBundle(prisma, menteeKeys)
      : null;
  const metrics = bundle
    ? computePodMenteeMetricsFromBundle(bundle, nameByUserId)
    : null;
  const trends = bundle
    ? computePodDailyTrendSeriesFromBundle(bundle, { windowDays: 90 })
    : null;
  const rejectionReasonBreakdowns = bundle
    ? computePodRejectionReasonBreakdowns(bundle)
    : null;

  const mentorKeys = pod.members
    .filter((m) => m.role === PodMemberRole.MENTOR)
    .map((m) => m.userKey);
  const slackEngagement = loadPodSlackEngagement({
    podName: pod.name,
    podDescription: pod.description,
    mentorUserKeys: mentorKeys,
    podMembers: pod.members.map((m) => ({
      userKey: m.userKey,
      role: m.role as "MENTOR" | "MENTEE",
    })),
    podMemberUserKeys: pod.members.map((m) => m.userKey),
  });

  const memberKeys = new Set(pod.members.map((m) => m.userKey));

  const savedCoachingPayload = pod.coachingInsight
    ? loadPodCoachingSavedPayload(pod.coachingInsight.reportJson)
    : null;

  const userProfiles = loadUserLookupProfiles();
  const joinLookup = buildPodMemberJoinLookup({ directory, profiles: userProfiles });
  const memberCards = enrichPodMemberCardsWithJoinDates(
    pod.members.map((m) => ({
      membershipId: m.id,
      userKey: m.userKey,
      displayName: getDisplayNameForUserKey(m.userKey, nameByUserId),
      role: m.role as "MENTOR" | "MENTEE",
    })),
    {
      directory,
      profiles: userProfiles,
      fleetExport: joinLookup.fleetExport,
    },
  );
  const fleetSyncMembers = buildMentorshipPodFleetSyncMembers(memberCards, {
    directory,
    profiles: userProfiles,
    lookup: joinLookup,
  });

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-10 px-5 py-14">
      <nav className="text-sm text-zinc-500">
        <Link href="/mentorship" className="hover:text-amber-200/90">
          Mentorship
        </Link>
        <span className="mx-2 text-zinc-700">/</span>
        <span className="text-zinc-400">{pod.name}</span>
      </nav>

      <header className="flex flex-wrap items-start justify-between gap-6 border-b border-zinc-800/80 pb-8">
        <div className="min-w-0 flex-1">
          <h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-zinc-50">
            {pod.name}
          </h1>
          {pod.description ? (
            <p className="mt-3 text-zinc-400">{pod.description}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <MentorshipPodPdfExport podId={pod.id} podName={pod.name} />
          <MentorshipConfigurePodModal
            podId={pod.id}
            defaultName={pod.name}
            defaultDescription={pod.description}
          />
          <MentorshipAddMemberModal
            podId={pod.id}
            directory={directory}
            memberKeysInPod={Array.from(memberKeys)}
          />
          <MentorshipDeletePodButton
            podId={pod.id}
            podName={pod.name}
            memberCount={pod.members.length}
            fromDetail
          />
        </div>
      </header>

      <MentorshipPodMembersBoard
        podId={pod.id}
        members={memberCards}
        joinDatesFileExists={joinLookup.fleetExport.fileExists}
        joinDatesRelativePath={joinLookup.fleetExport.fileRelativePath}
      />

      <MentorshipPodFleetDataSync podName={pod.name} members={fleetSyncMembers} />

      <MentorshipPodSlackEngagement snapshot={slackEngagement} />

      {trends ? <MentorshipPodTrendCharts trends={trends} /> : null}

      <section>
        <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-zinc-100">
          Coaching insights
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-zinc-500">
          Mentor-focused LLM summary from pod metrics and QA patterns. Generate on demand; not part
          of the PDF export.
        </p>
        {rejectionReasonBreakdowns ? (
          <div className="mt-6">
            <MentorshipPodRejectionReasonBreakdown
              allTime={rejectionReasonBreakdowns.allTime}
              last30Days={rejectionReasonBreakdowns.last30Days}
            />
          </div>
        ) : null}
        <div className="mt-6">
          <MentorshipPodCoachingPanel
            podId={pod.id}
            podName={pod.name}
            hasMentees={mentees.length > 0}
            coachingError={coachingError}
            initialSavedPayload={savedCoachingPayload}
            initialSavedRowUpdatedAtIso={
              pod.coachingInsight?.updatedAt.toISOString() ?? null
            }
          />
        </div>
      </section>

      <section>
        <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-zinc-100">
          Mentee metrics
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-zinc-500">
          Tasks (as author) and QA feedback mentees created as reviewers. Use{" "}
          <span className="text-zinc-400">Export PDF report</span> for a printable breakdown with
          Slack engagement, last 7- and 30-day windows, and 90-day historical trends.
        </p>
        <div className="mt-6">
          {metrics ? (
            <MentorshipPodMetrics snapshot={metrics} />
          ) : (
            <p className="text-sm text-zinc-600">Add at least one mentee to see metrics.</p>
          )}
        </div>
      </section>
    </div>
  );
}
