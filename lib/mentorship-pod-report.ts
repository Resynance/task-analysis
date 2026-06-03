import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { PodMemberRole } from "@/generated/prisma/enums";
import {
  computePodDailyTrendSeriesFromBundle,
  type PodTrendSeries,
} from "@/lib/mentorship-pod-trends";
import {
  computePodMenteeMetricsFromBundle,
  loadPodMenteeActivityBundle,
  type PodMenteeMetricsSnapshot,
} from "@/lib/mentorship-metrics";
import {
  buildPodMemberJoinLookup,
  enrichPodMemberCardsWithJoinDates,
} from "@/lib/mentorship-pod-member-join";
import type {
  MentorshipPodReportData,
  MentorshipPodReportMember,
  MentorshipPodReportMetrics,
  MentorshipPodReportRejectionReasonBreakdown,
  MentorshipPodReportSlackEngagement,
  MentorshipPodReportTrendSeries,
  MentorshipPodReportWindow,
} from "@/lib/mentorship-pod-report-types";
import {
  computePodRejectionReasonBreakdown,
  type PodRejectionReasonBreakdown,
} from "@/lib/mentorship-pod-rejection-reasons";
import {
  loadPodSlackEngagement,
  type PodSlackEngagementSnapshot,
} from "@/lib/mentorship-slack-engagement";
import { compareByLastName } from "@/lib/person-name-sort";
import {
  getDisplayNameForUserKey,
  normalizeCanonicalUserKeyString,
} from "@/lib/users-directory";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

export type {
  MentorshipPodReportData,
  MentorshipPodReportMember,
  MentorshipPodReportMetrics,
  MentorshipPodReportMenteeRow,
  MentorshipPodReportRejectionReasonBreakdown,
  MentorshipPodReportRejectionReasons,
  MentorshipPodReportSlackEngagement,
  MentorshipPodReportTrendSeries,
  MentorshipPodReportWindow,
} from "@/lib/mentorship-pod-report-types";
export { formatMentorshipPodWindowRange } from "@/lib/mentorship-pod-report-types";

function daysAgo(days: number, from: Date): Date {
  const d = new Date(from);
  d.setDate(d.getDate() - days);
  d.setHours(0, 0, 0, 0);
  return d;
}

function memberForSort(m: MentorshipPodReportMember) {
  const email = m.userKey.startsWith("email:")
    ? m.userKey.slice("email:".length)
    : m.label;
  return { displayName: m.label, email };
}

function sortMembers(members: MentorshipPodReportMember[]): MentorshipPodReportMember[] {
  return [...members].sort((a, b) =>
    compareByLastName(memberForSort(a), memberForSort(b)),
  );
}

function toReportMetrics(metrics: PodMenteeMetricsSnapshot): MentorshipPodReportMetrics {
  return {
    mentees: metrics.mentees.map((m) => ({
      userKey: m.userKey,
      label: m.label,
      promptCount: m.promptCount,
      feedbackCount: m.feedbackCount,
      qaRejectionRatePercent: m.qaRejectionRatePercent,
      lifecycleCounts: m.lifecycleCounts.map((c) => ({
        key: c.key,
        label: c.label,
        count: c.count,
      })),
    })),
    totals: {
      promptCount: metrics.totals.promptCount,
      feedbackCount: metrics.totals.feedbackCount,
      qaRejectionRatePercent: metrics.totals.qaRejectionRatePercent,
      lifecycleCounts: metrics.totals.lifecycleCounts.map((c) => ({
        key: c.key,
        label: c.label,
        count: c.count,
      })),
    },
  };
}

function toReportSlackEngagement(
  slack: PodSlackEngagementSnapshot,
): MentorshipPodReportSlackEngagement {
  return {
    channelName: slack.channelName,
    unavailableReason: slack.unavailableReason,
    latestHumanMessageAtIso: slack.latestHumanMessageAtIso,
    archiveUpdatedAtIso: slack.archiveUpdatedAtIso,
    archiveLooksStale: slack.archiveLooksStale,
    weeklyMessages: slack.weeklyMessages.map((w) => ({
      weekKey: w.weekKey,
      label: w.label,
      messageCount: w.messageCount,
    })),
    activeMembers: slack.activeMembers.map((w) => ({
      windowDays: w.windowDays,
      activeCount: w.activeCount,
      rosterCount: w.rosterCount,
      activePercent: w.activePercent,
      rosterScope: w.rosterScope,
    })),
    mentorReply: slack.mentorReply.map((w) => ({
      windowDays: w.windowDays,
      menteeStartedThreads: w.menteeStartedThreads,
      mentorRepliedThreads: w.mentorRepliedThreads,
      replyRatePercent: w.replyRatePercent,
    })),
  };
}

function toReportRejectionReasons(
  breakdown: PodRejectionReasonBreakdown,
): MentorshipPodReportRejectionReasonBreakdown {
  return {
    windowLabel: breakdown.windowLabel,
    rejectedFeedbackCount: breakdown.rejectedFeedbackCount,
    withReasonCount: breakdown.withReasonCount,
    withoutReasonCount: breakdown.withoutReasonCount,
    reasons: breakdown.reasons.map((r) => ({ reason: r.reason, count: r.count })),
    groupedReasons: breakdown.groupedReasons.map((r) => ({ reason: r.reason, count: r.count })),
  };
}

function emptyRejectionReasons(): MentorshipPodReportData["rejectionReasons"] {
  const empty = (label: string): MentorshipPodReportRejectionReasonBreakdown => ({
    windowLabel: label,
    rejectedFeedbackCount: 0,
    withReasonCount: 0,
    withoutReasonCount: 0,
    reasons: [],
    groupedReasons: [],
  });
  return {
    allTime: empty("All time"),
    last7Days: empty("Last 7 days"),
    last30Days: empty("Last 30 days"),
  };
}

function toReportTrends(trends: PodTrendSeries): MentorshipPodReportTrendSeries {
  return {
    windowDays: trends.windowDays,
    sinceIso: trends.sinceIso,
    untilIso: trends.untilIso,
    points: trends.points.map((p) => ({
      dateKey: p.dateKey,
      label: p.label,
      tasks: p.tasks,
      feedback: p.feedback,
      qaApproved: p.qaApproved,
      qaRejected: p.qaRejected,
      qaRejectionRatePercent: p.qaRejectionRatePercent,
    })),
  };
}

export async function buildMentorshipPodReportData(
  prisma: PrismaClient,
  podId: string,
  nameByUserId: Map<string, string>,
  generatedAt: Date = new Date(),
): Promise<MentorshipPodReportData | null> {
  const pod = await prisma.mentorshipPod.findUnique({
    where: { id: podId },
    include: { members: true },
  });
  if (!pod) return null;

  const mentors: MentorshipPodReportMember[] = [];
  const mentorKeys: string[] = [];
  const mentees: MentorshipPodReportMember[] = [];
  const menteeKeys: string[] = [];

  for (const m of pod.members) {
    const label = getDisplayNameForUserKey(
      normalizeCanonicalUserKeyString(m.userKey),
      nameByUserId,
    );
    const row: MentorshipPodReportMember = {
      userKey: m.userKey,
      label,
      role: m.role as "MENTOR" | "MENTEE",
    };
    if (m.role === PodMemberRole.MENTOR) {
      mentors.push(row);
      mentorKeys.push(m.userKey);
    } else {
      mentees.push(row);
      menteeKeys.push(m.userKey);
    }
  }

  const since7 = daysAgo(7, generatedAt);
  const since30 = daysAgo(30, generatedAt);

  const bundle =
    menteeKeys.length > 0
      ? await loadPodMenteeActivityBundle(prisma, menteeKeys)
      : null;

  const trends =
    bundle != null
      ? computePodDailyTrendSeriesFromBundle(bundle, {
          windowDays: 90,
          until: generatedAt,
        })
      : {
          windowDays: 90,
          sinceIso: daysAgo(90, generatedAt).toISOString(),
          untilIso: generatedAt.toISOString(),
          points: [],
        };

  const metrics7 =
    bundle != null
      ? computePodMenteeMetricsFromBundle(bundle, nameByUserId, { since: since7 })
      : emptyMetrics();
  const metrics30 =
    bundle != null
      ? computePodMenteeMetricsFromBundle(bundle, nameByUserId, { since: since30 })
      : emptyMetrics();

  const rejectionReasons =
    bundle != null
      ? {
          allTime: toReportRejectionReasons(
            computePodRejectionReasonBreakdown(bundle, { windowLabel: "All time" }),
          ),
          last7Days: toReportRejectionReasons(
            computePodRejectionReasonBreakdown(bundle, {
              since: since7,
              windowLabel: "Last 7 days",
            }),
          ),
          last30Days: toReportRejectionReasons(
            computePodRejectionReasonBreakdown(bundle, {
              since: since30,
              windowLabel: "Last 30 days",
            }),
          ),
        }
      : emptyRejectionReasons();

  const slackEngagement = toReportSlackEngagement(
    loadPodSlackEngagement({
      podName: pod.name,
      podDescription: pod.description,
      mentorUserKeys: mentorKeys,
      podMembers: pod.members.map((m) => ({
        userKey: m.userKey,
        role: m.role as "MENTOR" | "MENTEE",
      })),
      podMemberUserKeys: pod.members.map((m) => m.userKey),
    }),
  );

  const userProfiles = loadUserLookupProfiles();
  const joinLookup = buildPodMemberJoinLookup({ profiles: userProfiles });
  const menteesWithJoin = enrichPodMemberCardsWithJoinDates(
    mentees.map((m) => ({
      membershipId: m.userKey,
      userKey: m.userKey,
      displayName: m.label,
      role: "MENTEE" as const,
    })),
    {
      profiles: userProfiles,
      fleetExport: joinLookup.fleetExport,
      now: generatedAt,
    },
  ).map((m) => ({
    userKey: m.userKey,
    label: m.displayName,
    role: "MENTEE" as const,
    joinBucket: m.joinBucket,
    dateJoinedIso: m.dateJoinedIso,
    dateJoinedLabel: m.dateJoinedLabel,
    daysSinceJoin: m.daysSinceJoin,
  }));

  return {
    pod: {
      id: pod.id,
      name: pod.name,
      description: pod.description,
      mentors: sortMembers(mentors),
      mentees: sortMembers(menteesWithJoin),
    },
    generatedAtIso: generatedAt.toISOString(),
    joinDatesExportExists: joinLookup.fleetExport.fileExists,
    joinDatesExportRelativePath: joinLookup.fleetExport.fileRelativePath,
    slackEngagement,
    trends: toReportTrends(trends),
    last7Days: {
      label: "Last 7 days",
      sinceIso: since7.toISOString(),
      untilIso: generatedAt.toISOString(),
      metrics: toReportMetrics(metrics7),
    },
    last30Days: {
      label: "Last 30 days",
      sinceIso: since30.toISOString(),
      untilIso: generatedAt.toISOString(),
      metrics: toReportMetrics(metrics30),
    },
    rejectionReasons,
  };
}

function emptyMetrics(): PodMenteeMetricsSnapshot {
  return {
    mentees: [],
    totals: {
      promptCount: 0,
      feedbackCount: 0,
      qaRejectionRatePercent: null,
      lifecycleCounts: [],
    },
  };
}
