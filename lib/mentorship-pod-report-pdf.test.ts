import { describe, expect, it } from "vitest";
import type { MentorshipPodReportData } from "@/lib/mentorship-pod-report-types";
import { buildMentorshipPodReportPdfHtml } from "@/lib/mentorship-pod-report-pdf";

const emptyTotals = {
  promptCount: 0,
  feedbackCount: 0,
  qaRejectionRatePercent: null,
  lifecycleCounts: [],
};

const emptyRejectionReasons = {
  allTime: {
    windowLabel: "All time",
    rejectedFeedbackCount: 0,
    withReasonCount: 0,
    withoutReasonCount: 0,
    reasons: [],
  },
  last7Days: {
    windowLabel: "Last 7 days",
    rejectedFeedbackCount: 0,
    withReasonCount: 0,
    withoutReasonCount: 0,
    reasons: [],
  },
  last30Days: {
    windowLabel: "Last 30 days",
    rejectedFeedbackCount: 0,
    withReasonCount: 0,
    withoutReasonCount: 0,
    reasons: [],
  },
};

function sampleData(): MentorshipPodReportData {
  const metrics = {
    mentees: [
      {
        userKey: "email:ada@example.com",
        label: "Ada Lovelace",
        promptCount: 3,
        feedbackCount: 2,
        qaRejectionRatePercent: 50,
        lifecycleCounts: [
          { key: "production", label: "Production", count: 2 },
          { key: "staging", label: "Staging", count: 1 },
        ],
      },
    ],
    totals: {
      promptCount: 3,
      feedbackCount: 2,
      qaRejectionRatePercent: 50,
      lifecycleCounts: [
        { key: "production", label: "Production", count: 2 },
        { key: "staging", label: "Staging", count: 1 },
      ],
    },
  };

  const slackEngagement = {
    channelName: "ext-fleet-mentoring-3-timelords",
    unavailableReason: null,
    latestHumanMessageAtIso: "2026-05-17T18:00:00.000Z",
    archiveUpdatedAtIso: "2026-05-18T10:00:00.000Z",
    archiveLooksStale: false,
    weeklyMessages: [
      { weekKey: "2026-W19", label: "May 5", messageCount: 12 },
      { weekKey: "2026-W20", label: "May 12", messageCount: 24 },
    ],
    activeMembers: [
      {
        windowDays: 7 as const,
        activeCount: 8,
        rosterCount: 12,
        activePercent: 66.7,
        rosterScope: "pod" as const,
      },
      {
        windowDays: 30 as const,
        activeCount: 11,
        rosterCount: 12,
        activePercent: 91.7,
        rosterScope: "pod" as const,
      },
    ],
    mentorReply: [
      {
        windowDays: 7 as const,
        menteeStartedThreads: 5,
        mentorRepliedThreads: 4,
        replyRatePercent: 80,
      },
      {
        windowDays: 30 as const,
        menteeStartedThreads: 18,
        mentorRepliedThreads: 14,
        replyRatePercent: 77.8,
      },
    ],
  };

  const trends = {
    windowDays: 90,
    sinceIso: "2026-02-18T00:00:00.000Z",
    untilIso: "2026-05-18T12:00:00.000Z",
    points: [
      {
        dateKey: "2026-05-17",
        label: "May 17",
        tasks: 1,
        feedback: 1,
        qaApproved: 0,
        qaRejected: 1,
        qaRejectionRatePercent: 100,
      },
    ],
  };

  return {
    pod: {
      id: "pod1",
      name: "timelords",
      description: "Slack channel #ext-fleet-mentoring-3-timelords (C0AMGTU4ETT)",
      mentors: [{ userKey: "email:m@example.com", label: "Mentor One", role: "MENTOR" }],
      mentees: [
        {
          userKey: "email:ada@example.com",
          label: "Ada Lovelace",
          role: "MENTEE",
          joinBucket: "last_7_days",
          daysSinceJoin: 1,
          dateJoinedLabel: "May 17, 2026",
          dateJoinedIso: "2026-05-17T00:00:00.000Z",
        },
      ],
    },
    generatedAtIso: "2026-05-18T12:00:00.000Z",
    joinDatesExportExists: true,
    joinDatesExportRelativePath: "users/users_with_join_dates.json",
    slackEngagement,
    trends,
    last7Days: {
      label: "Last 7 days",
      sinceIso: "2026-05-11T00:00:00.000Z",
      untilIso: "2026-05-18T12:00:00.000Z",
      metrics,
    },
    last30Days: {
      label: "Last 30 days",
      sinceIso: "2026-04-18T00:00:00.000Z",
      untilIso: "2026-05-18T12:00:00.000Z",
      metrics: { mentees: [], totals: emptyTotals },
    },
    rejectionReasons: {
      ...emptyRejectionReasons,
      last7Days: {
        windowLabel: "Last 7 days",
        rejectedFeedbackCount: 2,
        withReasonCount: 2,
        withoutReasonCount: 0,
        reasons: [
          { reason: "Unclear or ambiguous", count: 1 },
          { reason: "Does not follow user story", count: 1 },
        ],
      },
    },
  };
}

describe("mentorship-pod-report-pdf", () => {
  it("omits mentees without task feedback from the feedback table", () => {
    const data = sampleData();
    data.last7Days.metrics.mentees.push({
      userKey: "email:bob@example.com",
      label: "Bob Writer",
      promptCount: 1,
      feedbackCount: 0,
      qaRejectionRatePercent: null,
      lifecycleCounts: [],
    });
    const html = buildMentorshipPodReportPdfHtml({ data });
    const feedbackTable = html.match(
      /Feedback by mentee<\/h3>\s*<table class="mentees mentees-feedback">[\s\S]*?<\/table>/,
    )?.[0];
    expect(feedbackTable).toBeDefined();
    expect(feedbackTable).toContain("Ada Lovelace");
    expect(feedbackTable).not.toContain("Bob Writer");
  });

  it("builds printable HTML with tasks, feedback, and QA rejection", () => {
    const html = buildMentorshipPodReportPdfHtml({ data: sampleData() });
    expect(html).toContain("timelords");
    expect(html).toContain("ext-fleet-mentoring-3-timelords");
    expect(html).toContain("Last 7 days");
    expect(html).toContain("Last 30 days");
    expect(html).toContain("roster-compact");
    expect(html).toContain("roster-mentees-grid");
    expect(html).not.toContain("roster-cols");
    expect(html).toContain("Ada Lovelace");
    expect(html).toContain("QA rejection");
    expect(html).toContain("50%");
    expect(html).toContain("Slack engagement");
    expect(html).toContain("Active members · 7d");
    expect(html).toContain("Mentor reply rate · 30d");
    expect(html).toContain("Weekly Slack messages");
    expect(html).toContain("Historical trends");
    expect(html).toContain("Tasks by mentee (by join date)");
    expect(html).toContain("Feedback by mentee");
    expect(html).toContain("QA feedback rejection reasons");
    expect(html).toContain("Unclear or ambiguous");
    expect(html).toContain("Does not follow user story");
    expect(html).toContain("rejection-reasons-grid");
    expect(html).toContain("Joined in the last 7 days");
    expect(html).toContain("join-row-last_7_days");
    expect(html).toContain("Tasks &amp; feedback");
    expect(html).toContain("print-color-adjust: exact");
    expect(html).toContain('fill="#d97706"');
    expect(html).toContain("legend-label");
    expect(html).toContain("background-color:#d97706");
    expect(html).toContain("Task lifecycle");
    expect(html).toContain("Production");
    expect(html).toContain("lifecycle-badges-compact");
    expect(html).not.toContain("Rubric");
    expect(html).not.toContain("Scored");
    expect(html).not.toContain("Tiers");
    expect(html).toContain("window.print");
  });
});
