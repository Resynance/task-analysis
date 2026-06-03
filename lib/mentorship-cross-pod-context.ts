import { PodMemberRole } from "@/generated/prisma/enums";
import type { MentorshipPodCoachingSavedPayload } from "@/lib/mentorship-pod-coaching-types";
import { loadPodCoachingSavedPayload } from "@/lib/mentorship-pod-coaching-load";
import {
  computePodMenteeMetricsFromBundle,
  formatPodQaFeedbackOutcomeSummary,
  loadPodMenteeActivityBundle,
  type PodMenteeMetricsSnapshot,
} from "@/lib/mentorship-metrics";
import {
  computeChannelMemberMessageStats,
  computePodSlackEngagementFromDb,
  lookupEmailsForSlackUsers,
  queryChannelHumanMessages,
  queryChannelRosterUserIds,
  resolveMentorSlackUserIds,
  type ChannelMemberMessageStats,
  type PodSlackEngagementSnapshot,
} from "@/lib/mentorship-slack-engagement";
import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";
import {
  formatSlackMemberLabel,
  loadSlackUserDisplayNames,
} from "@/lib/mentorship-slack-users";
import { MENTORSHIP_QA_METRICS_CONTEXT_NOTE } from "@/lib/mentorship-qa-review-language";
import { getDisplayNameForUserKey } from "@/lib/users-directory-keys";

const MS_30_DAYS = 30 * 86400000;

export type CrossPodPodContextInput = {
  podId: string;
  podName: string;
  podDescription: string | null;
  mentorUserKeys: string[];
  mentorLabels: string[];
  menteeCount: number;
  metricsAllTime: PodMenteeMetricsSnapshot | null;
  metrics30d: PodMenteeMetricsSnapshot | null;
  slack: PodSlackEngagementSnapshot | null;
  slackLeaders: ChannelMemberMessageStats[];
  coaching: MentorshipPodCoachingSavedPayload | null;
  coachingGeneratedThisRun: boolean;
  coachingGenerateError: string | null;
};

function formatLifecycleShort(
  counts: PodMenteeMetricsSnapshot["totals"]["lifecycleCounts"],
): string {
  if (counts.length === 0) return "none";
  return counts.map((c) => `${c.label}: ${c.count}`).join(", ");
}

function formatMetricsSummary(label: string, metrics: PodMenteeMetricsSnapshot): string[] {
  const t = metrics.totals;
  return [
    `${label}: ${t.promptCount} tasks; ${formatPodQaFeedbackOutcomeSummary(t)}; lifecycle: ${formatLifecycleShort(t.lifecycleCounts)}`,
    ...metrics.mentees.map(
      (m) =>
        `  - ${m.label}: ${m.promptCount} tasks; ${formatPodQaFeedbackOutcomeSummary(m)}`,
    ),
  ];
}

function formatSlackSummary(
  slack: PodSlackEngagementSnapshot | null,
  leaders: ChannelMemberMessageStats[],
  nameByUserId: Map<string, string>,
): string[] {
  if (!slack) return ["Slack: not loaded."];
  if (slack.unavailableReason) {
    return [`Slack: unavailable (${slack.unavailableReason})`];
  }
  const lines = [
    slack.channelName ? `Slack channel: #${slack.channelName}` : "Slack channel: (matched)",
  ];
  if (slack.archiveLooksStale) {
    lines.push("Slack archive may be stale for 7d/30d stats.");
  }
  for (const w of slack.activeMembers) {
    const rosterLabel =
      w.rosterScope === "pod" ? "pod members" : "channel roster";
    lines.push(
      `Active ${w.windowDays}d: ${w.activeCount}/${w.rosterCount} ${rosterLabel} (${w.activePercent ?? "n/a"}%)`,
    );
  }
  for (const mr of slack.mentorReply) {
    lines.push(
      `Mentor reply on mentee threads ${mr.windowDays}d: ${mr.mentorRepliedThreads}/${mr.menteeStartedThreads} (${mr.replyRatePercent ?? "n/a"}%)`,
    );
  }
  const recent = slack.weeklyMessages.slice(-3);
  if (recent.length > 0) {
    lines.push(
      `Recent weekly messages: ${recent.map((w) => `${w.label}: ${w.messageCount}`).join("; ")}`,
    );
  }
  if (leaders.length > 0) {
    lines.push("Top Slack posters (30d human messages):");
    for (const l of leaders.slice(0, 6)) {
      const label = formatSlackMemberLabel({
        slackUserId: l.slackUserId,
        email: l.email,
        slackDisplayNames: l.slackDisplayNames,
      });
      const role = l.isMentor ? "mentor" : "member";
      lines.push(
        `  - ${label} (${role}): ${l.messageCount30d} msgs (30d), ${l.messageCount7d} (7d)`,
      );
    }
  }
  return lines;
}

function formatCoachingExcerpt(
  coaching: MentorshipPodCoachingSavedPayload | null,
  generatedThisRun: boolean,
  generateError: string | null,
): string[] {
  if (generateError) {
    return [`Pod coaching: generation failed — ${generateError}`];
  }
  if (!coaching) {
    return ["Pod coaching: not available (no mentee activity or not generated)."];
  }
  const r = coaching.result;
  const lines = [
    generatedThisRun
      ? "Pod coaching: generated fresh for this cross-pod run."
      : `Pod coaching: saved ${coaching.savedAt.slice(0, 10)}.`,
    `Overview: ${r.overview}`,
    ...(r.strengths.length > 0
      ? [`Strengths: ${r.strengths.slice(0, 3).join(" | ")}`]
      : []),
  ];
  if (r.coachingPriorities.length > 0) {
    lines.push(
      `Top priorities: ${r.coachingPriorities
        .slice(0, 2)
        .map((p) => `${p.theme} — ${p.observation}`)
        .join(" || ")}`,
    );
  }
  return lines;
}

export function formatCrossPodPodBlock(
  input: CrossPodPodContextInput,
  nameByUserId: Map<string, string>,
): string {
  const parts = [
    `### Pod: ${input.podName}`,
    input.podDescription?.trim()
      ? `Description: ${input.podDescription.trim()}`
      : null,
    `Mentors (${input.mentorLabels.length}): ${
      input.mentorLabels.length > 0 ? input.mentorLabels.join(", ") : "(none)"
    }`,
    `Mentees: ${input.menteeCount}`,
    "",
    ...formatCoachingExcerpt(
      input.coaching,
      input.coachingGeneratedThisRun,
      input.coachingGenerateError,
    ),
    "",
  ].filter((line): line is string => line != null);

  if (input.metricsAllTime) {
    parts.push(...formatMetricsSummary("All-time mentee activity", input.metricsAllTime));
  } else {
    parts.push("All-time mentee activity: no mentees or no imported activity.");
  }
  parts.push("");
  if (input.metrics30d) {
    parts.push(...formatMetricsSummary("Last 30 days", input.metrics30d));
  }
  parts.push("");
  parts.push(...formatSlackSummary(input.slack, input.slackLeaders, nameByUserId));

  return parts.join("\n");
}

export function buildCrossPodSlackLeadersForPod(
  db: SqliteQuery,
  input: {
    podName: string;
    podDescription: string | null;
    mentorUserKeys: string[];
    podMembers?: Array<{ userKey: string; role: string }>;
    podMemberUserKeys?: string[];
    now?: Date;
    topN?: number;
  },
): {
  slack: PodSlackEngagementSnapshot;
  leaders: ChannelMemberMessageStats[];
} {
  const now = input.now ?? new Date();
  const slack = computePodSlackEngagementFromDb(db, {
    podName: input.podName,
    podDescription: input.podDescription,
    mentorUserKeys: input.mentorUserKeys,
    podMembers: input.podMembers?.map((m) => ({
      userKey: m.userKey,
      role: m.role === "MENTOR" ? ("MENTOR" as const) : ("MENTEE" as const),
    })),
    podMemberUserKeys: input.podMemberUserKeys,
    now,
  });
  if (!slack.channelId) {
    return { slack, leaders: [] };
  }

  const messages = queryChannelHumanMessages(db, slack.channelId);
  const roster = queryChannelRosterUserIds(db, slack.channelId);
  const mentorIds = resolveMentorSlackUserIds(
    db,
    slack.channelId,
    input.podMembers?.length
      ? input.podMembers
          .filter((m) => m.role === "MENTOR")
          .map((m) => m.userKey)
      : input.mentorUserKeys,
    { channelName: input.podName },
  );
  const emailsByUser = lookupEmailsForSlackUsers(db, roster);
  const slackDisplayNames = loadSlackUserDisplayNames(db);
  const leaders = computeChannelMemberMessageStats(
    messages,
    roster,
    mentorIds,
    emailsByUser,
    now,
    slackDisplayNames,
  ).slice(0, input.topN ?? 8);

  return { slack, leaders };
}

export async function buildCrossPodPodContextInput(
  prisma: Parameters<typeof loadPodMenteeActivityBundle>[0],
  pod: {
    id: string;
    name: string;
    description: string | null;
    members: Array<{ userKey: string; role: string }>;
    coachingInsight: { reportJson: unknown } | null;
  },
  options: {
    nameByUserId: Map<string, string>;
    slackDb: SqliteQuery | null;
    now?: Date;
  },
): Promise<Omit<CrossPodPodContextInput, "coachingGeneratedThisRun" | "coachingGenerateError">> {
  const now = options.now ?? new Date();
  const since30 = new Date(now.getTime() - MS_30_DAYS);
  const menteeKeys = pod.members
    .filter((m) => m.role === PodMemberRole.MENTEE)
    .map((m) => m.userKey);
  const mentorUserKeys = pod.members
    .filter((m) => m.role === PodMemberRole.MENTOR)
    .map((m) => m.userKey);
  const mentorLabels = mentorUserKeys.map((k) =>
    getDisplayNameForUserKey(k, options.nameByUserId),
  );

  let metricsAllTime: PodMenteeMetricsSnapshot | null = null;
  let metrics30d: PodMenteeMetricsSnapshot | null = null;

  if (menteeKeys.length > 0) {
    const bundle = await loadPodMenteeActivityBundle(prisma, menteeKeys);
    metricsAllTime = computePodMenteeMetricsFromBundle(bundle, options.nameByUserId);
    metrics30d = computePodMenteeMetricsFromBundle(bundle, options.nameByUserId, {
      since: since30,
    });
  }

  let slack: PodSlackEngagementSnapshot | null = null;
  let slackLeaders: ChannelMemberMessageStats[] = [];
  if (options.slackDb) {
    const built = buildCrossPodSlackLeadersForPod(options.slackDb, {
      podName: pod.name,
      podDescription: pod.description,
      mentorUserKeys,
      podMembers: pod.members,
      podMemberUserKeys: pod.members.map((m) => m.userKey),
      now,
    });
    slack = built.slack;
    slackLeaders = built.leaders;
  }

  const coaching = pod.coachingInsight
    ? loadPodCoachingSavedPayload(pod.coachingInsight.reportJson)
    : null;

  return {
    podId: pod.id,
    podName: pod.name,
    podDescription: pod.description,
    mentorUserKeys,
    mentorLabels,
    menteeCount: menteeKeys.length,
    metricsAllTime,
    metrics30d,
    slack,
    slackLeaders,
    coaching,
  };
}

export function buildMentorshipCrossPodContextBlock(
  pods: CrossPodPodContextInput[],
  nameByUserId: Map<string, string>,
): string {
  const header = [
    "# Fleet mentorship cross-pod comparison",
    "Compare pods using mentee task/QA metrics, Slack engagement, and per-pod coaching summaries.",
    MENTORSHIP_QA_METRICS_CONTEXT_NOTE,
    "",
  ];

  const podBlocks = pods.map((p) => formatCrossPodPodBlock(p, nameByUserId));

  const fleetSlack = pods
    .flatMap((p) =>
      p.slackLeaders.map((l) => ({
        podName: p.podName,
        leader: l,
      })),
    )
    .filter((x) => x.leader.messageCount30d > 0)
    .sort(
      (a, b) =>
        b.leader.messageCount30d - a.leader.messageCount30d ||
        b.leader.messageCount7d - a.leader.messageCount7d,
    )
    .slice(0, 12);

  const fleetLines =
    fleetSlack.length > 0
      ? [
          "",
          "## Fleet-wide Slack activity leaders (30d)",
          ...fleetSlack.map(({ podName, leader }) => {
            const label = formatSlackMemberLabel({
              slackUserId: leader.slackUserId,
              email: leader.email,
              slackDisplayNames: leader.slackDisplayNames,
            });
            const role = leader.isMentor ? "mentor" : "member";
            return `- ${label} in ${podName} (${role}): ${leader.messageCount30d} msgs (30d)`;
          }),
        ]
      : [];

  return [...header, ...podBlocks, ...fleetLines].join("\n\n");
}
