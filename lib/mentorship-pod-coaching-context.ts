import { getFeedbackRejectionReasonLabel } from "@/lib/feedback-rejection-reason";
import { getFeedbackQaOutcome } from "@/lib/feedback-qa-outcome";
import {
  computePodRejectionReasonBreakdowns,
  formatPodRejectionReasonBreakdownBlock,
} from "@/lib/mentorship-pod-rejection-reasons";
import {
  computePodMenteeMetricsFromBundle,
  feedbackReviewerMatchesMentee,
  formatPodQaFeedbackOutcomeSummary,
  type PodMenteeActivityBundle,
  type PodMenteeMetricsSnapshot,
} from "@/lib/mentorship-metrics";
import { getDisplayNameForUserKey } from "@/lib/users-directory-keys";
import type { PodSlackEngagementSnapshot } from "@/lib/mentorship-slack-engagement";
import { MENTORSHIP_QA_METRICS_CONTEXT_NOTE } from "@/lib/mentorship-qa-review-language";

const MS_30_DAYS = 30 * 86400000;

function excerpt(text: string, maxLen: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= maxLen) return t;
  return `${t.slice(0, maxLen - 1)}…`;
}

function formatLifecycleLine(
  counts: PodMenteeMetricsSnapshot["totals"]["lifecycleCounts"],
): string {
  if (counts.length === 0) return "none";
  return counts
    .map((c) => `${c.label}: ${c.count}`)
    .join(", ");
}

function formatMetricsBlock(
  label: string,
  metrics: PodMenteeMetricsSnapshot,
): string[] {
  const lines = [
    `## ${label}`,
    `Pod totals — tasks: ${metrics.totals.promptCount}; QA reviews by mentees: ${formatPodQaFeedbackOutcomeSummary(metrics.totals)}; lifecycle (task import status, separate from QA reviews): ${formatLifecycleLine(metrics.totals.lifecycleCounts)}`,
    `Note: ${MENTORSHIP_QA_METRICS_CONTEXT_NOTE}`,
  ];
  if (metrics.mentees.length === 0) {
    lines.push("No mentees with activity in this window.");
    return lines;
  }
  lines.push("Per mentee:");
  for (const m of metrics.mentees) {
    lines.push(
      `- ${m.label}: ${m.promptCount} tasks; ${formatPodQaFeedbackOutcomeSummary(m)}; lifecycle: ${formatLifecycleLine(m.lifecycleCounts)}`,
    );
  }
  return lines;
}

function formatSlackBlock(slack: PodSlackEngagementSnapshot | null): string[] {
  if (!slack) return ["## Slack engagement", "Not loaded."];
  if (slack.unavailableReason) {
    return ["## Slack engagement", `Unavailable: ${slack.unavailableReason}`];
  }
  const lines = ["## Slack engagement"];
  if (slack.channelName) {
    lines.push(`Channel: #${slack.channelName}`);
  }
  if (slack.archiveLooksStale) {
    lines.push(
      "Warning: slackdump archive may be stale for 7d/30d active-member stats.",
    );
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
      `Mentor reply on mentee-started threads (${mr.windowDays}d): ${mr.mentorRepliedThreads}/${mr.menteeStartedThreads} (${mr.replyRatePercent ?? "n/a"}%)`,
    );
  }
  const recentWeeks = slack.weeklyMessages.slice(-4);
  if (recentWeeks.length > 0) {
    lines.push(
      `Recent weekly messages: ${recentWeeks.map((w) => `${w.label}: ${w.messageCount}`).join("; ")}`,
    );
  }
  return lines;
}

export type PodCoachingFeedbackSample = {
  menteeLabel: string;
  outcome: string;
  excerpt: string;
  rejectionHint: string | null;
};

export function collectPodCoachingFeedbackSamples(
  bundle: PodMenteeActivityBundle,
  nameByUserId: Map<string, string>,
  feedbackWithBody: Array<{
    body: string;
    extra: unknown;
    createdById: string | null;
    createdByName: string | null;
    createdByEmail: string | null;
    createdAt: Date;
    sourceCreated: Date | null;
  }>,
  options?: { since?: Date; maxSamples?: number },
): PodCoachingFeedbackSample[] {
  const since = options?.since;
  const maxSamples = options?.maxSamples ?? 18;
  const samples: PodCoachingFeedbackSample[] = [];

  const labelByMatcherKey = new Map(
    bundle.menteeMatchers.map((m) => [
      m.rawKey,
      getDisplayNameForUserKey(m.rawKey, nameByUserId),
    ]),
  );

  for (const r of feedbackWithBody) {
    if (samples.length >= maxSamples) break;
    const created = r.sourceCreated ?? r.createdAt;
    if (since && created < since) continue;

    const matcher = bundle.menteeMatchers.find((m) =>
      feedbackReviewerMatchesMentee(r, m),
    );
    if (!matcher) continue;
    const matchedMenteeKey = matcher.rawKey;

    const outcome = getFeedbackQaOutcome(r.extra);
    const rejectionHint =
      outcome === "rejected" ? getFeedbackRejectionReasonLabel(r.extra) : null;

    samples.push({
      menteeLabel: labelByMatcherKey.get(matchedMenteeKey) ?? matchedMenteeKey,
      outcome,
      excerpt: excerpt(r.body, 280),
      rejectionHint,
    });
  }

  return samples;
}

export function buildMentorshipPodCoachingContextBlock(input: {
  bundle: PodMenteeActivityBundle;
  nameByUserId: Map<string, string>;
  slack: PodSlackEngagementSnapshot | null;
  feedbackSamples: PodCoachingFeedbackSample[];
}): string {
  const now = new Date();
  const since30 = new Date(now.getTime() - MS_30_DAYS);

  const allTime = computePodMenteeMetricsFromBundle(
    input.bundle,
    input.nameByUserId,
  );
  const last30 = computePodMenteeMetricsFromBundle(input.bundle, input.nameByUserId, {
    since: since30,
  });

  const rejectionReasons = computePodRejectionReasonBreakdowns(input.bundle);

  const parts = [
    ...formatMetricsBlock("All time (imported activity)", allTime),
    "",
    ...formatMetricsBlock("Last 30 days", last30),
    "",
    "## Iteration rejection reasons (rejection_reason_label when mentee rejected an iteration)",
    ...formatPodRejectionReasonBreakdownBlock(rejectionReasons.allTime),
    "",
    ...formatPodRejectionReasonBreakdownBlock(rejectionReasons.last30Days),
    "",
    ...formatSlackBlock(input.slack),
  ];

  if (input.feedbackSamples.length > 0) {
    parts.push(
      "",
      "## QA review samples (excerpts; approved iteration vs rejected iteration with feedback)",
    );
    for (const s of input.feedbackSamples) {
      const hint = s.rejectionHint ? ` feedback_rejection_reason=${s.rejectionHint}` : "";
      parts.push(
        `- [feedback ${s.outcome}] ${s.menteeLabel}${hint}: ${JSON.stringify(s.excerpt)}`,
      );
    }
  } else {
    parts.push("", "## QA feedback samples", "None in scope.");
  }

  return parts.join("\n");
}
