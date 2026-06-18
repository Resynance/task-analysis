import { describe, expect, it } from "vitest";
import { buildCoreTeamApplicantReportHtml } from "@/lib/core-team-applications-report-pdf";
import type { CoreTeamApplicantReportPdfInput } from "@/lib/core-team-applications-report-pdf-data";

const sampleReport: CoreTeamApplicantReportPdfInput = {
  generatedAtIso: "2026-06-04T12:00:00.000Z",
  user: {
    userId: "user-1",
    displayName: "Jane Writer",
    email: "jane@example.com",
    fleetExpertUrl: "https://fleet.example/experts/user-1",
  },
  tasks: {
    fetchedAtIso: "2026-06-03T10:00:00.000Z",
    total: 12,
    inProduction: 5,
    averageRevisionCount: 2.4,
    revisionStatsNote: null,
  },
  feedback: {
    fetchedAtIso: "2026-06-03T10:00:00.000Z",
    total: 20,
    accepted: 14,
    rejected: 6,
    rejectionPercent: 30,
  },
  slack: {
    computedAtIso: "2026-06-04T11:00:00.000Z",
    designerChannels: [
      {
        channelName: "ext-fleet-task-designers",
        messageCount: 5,
        responseCount: 12,
      },
    ],
    mentorshipChannels: [
      {
        channelName: "mentoring-4-menturions",
        messageCount: 43,
        responseCount: 217,
      },
    ],
    manualSlackUserIds: ["U0ABC123"],
  },
  slackEngagement: {
    analyzedAtIso: "2026-06-04T11:30:00.000Z",
    helpfulnessGrade: "good",
    engagementGrade: "excellent",
    helpfulnessSummary: "Regularly answers rubric questions with useful detail.",
    engagementSummary: "Very active in mentorship threads.",
    strengths: ["Proactive thread replies"],
    concerns: [],
    notableExamples: ["Explained QA rejection patterns to a teammate"],
    dataNote: "Based on archived Slack messages.",
    messageStats: {
      channelCount: 2,
      messageCount: 48,
      responseCount: 229,
      transcriptMessageCount: 120,
      transcriptTruncated: false,
    },
  },
  shortlist: null,
  interestSurvey: {
    email: "jane@example.com",
    fullName: "Jane Writer",
    username: "jane@example.com",
    submittedAtRaw: "2026/06/11 6:16:44 PM EST",
    submittedAtIso: "2026-06-11T23:16:44.000Z",
    totalScore: "0.00 / 8",
    answers: [
      {
        question: "Please detail any prior relevant experience you have for this role.",
        answer: "Led QA teams for two years.",
        score: "-- / 0",
        feedback: null,
      },
    ],
  },
};

describe("core-team-applications-report-pdf", () => {
  it("renders task, feedback, slack, and engagement sections", () => {
    const html = buildCoreTeamApplicantReportHtml(sampleReport);
    expect(html).toContain("Jane Writer");
    expect(html).toContain("Total tasks");
    expect(html).toContain("12");
    expect(html).toContain("In production");
    expect(html).toContain("5");
    expect(html).toContain("2.4");
    expect(html).toContain("Rejection rate");
    expect(html).toContain("30%");
    expect(html).toContain("#task-designers");
    expect(html).toContain("43");
    expect(html).toContain("Slack engagement review");
    expect(html).toContain("Interest application survey");
    expect(html).toContain("Led QA teams");
    expect(html).toContain("Good");
    expect(html).toContain("Excellent");
  });
});
