/**
 * Client-safe types and helpers for pod PDF export (no fs / Prisma).
 */

import type { PodMemberJoinMeta } from "@/lib/mentorship-pod-member-join-ui";

export type MentorshipPodReportLifecycleCount = {
  key: string;
  label: string;
  count: number;
};

export type MentorshipPodReportMenteeRow = {
  userKey: string;
  label: string;
  promptCount: number;
  feedbackCount: number;
  qaRejectionRatePercent: number | null;
  lifecycleCounts: MentorshipPodReportLifecycleCount[];
};

export type MentorshipPodReportMetrics = {
  mentees: MentorshipPodReportMenteeRow[];
  totals: {
    promptCount: number;
    feedbackCount: number;
    qaRejectionRatePercent: number | null;
    lifecycleCounts: MentorshipPodReportLifecycleCount[];
  };
};

export type MentorshipPodReportTrendPoint = {
  dateKey: string;
  label: string;
  tasks: number;
  feedback: number;
  qaApproved: number;
  qaRejected: number;
  qaRejectionRatePercent: number | null;
};

export type MentorshipPodReportTrendSeries = {
  windowDays: number;
  sinceIso: string;
  untilIso: string;
  points: MentorshipPodReportTrendPoint[];
};

export type MentorshipPodReportMember = {
  userKey: string;
  label: string;
  role: "MENTOR" | "MENTEE";
} & Partial<PodMemberJoinMeta>;

export type MentorshipPodReportRejectionReasonRow = {
  reason: string;
  count: number;
};

/** Counts of rejection_reason_label on rejected QA feedback created by mentees. */
export type MentorshipPodReportRejectionReasonBreakdown = {
  windowLabel: string;
  rejectedFeedbackCount: number;
  withReasonCount: number;
  withoutReasonCount: number;
  /** Raw compound labels counted as-is. */
  reasons: MentorshipPodReportRejectionReasonRow[];
  /** Compound labels split into atomic reasons — each tallied once per feedback row. */
  groupedReasons: MentorshipPodReportRejectionReasonRow[];
};

export type MentorshipPodReportWindow = {
  label: string;
  sinceIso: string;
  untilIso: string;
  metrics: MentorshipPodReportMetrics;
};

export type MentorshipPodReportRejectionReasons = {
  allTime: MentorshipPodReportRejectionReasonBreakdown;
  last7Days: MentorshipPodReportRejectionReasonBreakdown;
  last30Days: MentorshipPodReportRejectionReasonBreakdown;
};

export type MentorshipPodReportSlackWeeklyPoint = {
  weekKey: string;
  label: string;
  messageCount: number;
};

export type MentorshipPodReportSlackActiveWindow = {
  windowDays: 7 | 30;
  activeCount: number;
  rosterCount: number;
  activePercent: number | null;
  rosterScope: "pod" | "channel";
};

export type MentorshipPodReportSlackMentorReply = {
  windowDays: 7 | 30;
  menteeStartedThreads: number;
  mentorRepliedThreads: number;
  replyRatePercent: number | null;
};

export type MentorshipPodReportSlackEngagement = {
  channelName: string | null;
  unavailableReason: string | null;
  latestHumanMessageAtIso: string | null;
  archiveUpdatedAtIso: string | null;
  archiveLooksStale: boolean;
  weeklyMessages: MentorshipPodReportSlackWeeklyPoint[];
  activeMembers: MentorshipPodReportSlackActiveWindow[];
  mentorReply: MentorshipPodReportSlackMentorReply[];
};

export type MentorshipPodReportData = {
  pod: {
    id: string;
    name: string;
    description: string | null;
    mentors: MentorshipPodReportMember[];
    mentees: MentorshipPodReportMember[];
  };
  generatedAtIso: string;
  joinDatesExportExists: boolean;
  joinDatesExportRelativePath: string;
  slackEngagement: MentorshipPodReportSlackEngagement;
  trends: MentorshipPodReportTrendSeries;
  last7Days: MentorshipPodReportWindow;
  last30Days: MentorshipPodReportWindow;
  rejectionReasons: MentorshipPodReportRejectionReasons;
};

function formatWindowLabel(since: Date, until: Date): string {
  const opts: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
  };
  const start = since.toLocaleDateString(undefined, opts);
  const end = until.toLocaleDateString(undefined, opts);
  return `${start} – ${end}`;
}

export function formatMentorshipPodWindowRange(
  window: MentorshipPodReportWindow,
): string {
  return formatWindowLabel(new Date(window.sinceIso), new Date(window.untilIso));
}
