import { describe, expect, it } from "vitest";
import {
  buildMentorshipCrossPodContextBlock,
  formatCrossPodPodBlock,
  type CrossPodPodContextInput,
} from "@/lib/mentorship-cross-pod-context";

const basePod: CrossPodPodContextInput = {
  podId: "p1",
  podName: "Pod Alpha",
  podDescription: null,
  mentorUserKeys: ["email:mentor@example.com"],
  mentorLabels: ["Mentor One"],
  menteeCount: 2,
  metricsAllTime: {
    mentees: [
      {
        userKey: "email:ada@example.com",
        label: "Ada",
        promptCount: 3,
        feedbackCount: 2,
        qaFeedbackApproved: 1,
        qaFeedbackRejected: 1,
        qaFeedbackUnclassified: 0,
        qaRejectionRatePercent: 50,
        lifecycleCounts: [{ key: "production", label: "Production", count: 2 }],
      },
    ],
    totals: {
      promptCount: 3,
      feedbackCount: 2,
      qaFeedbackApproved: 1,
      qaFeedbackRejected: 1,
      qaFeedbackUnclassified: 0,
      qaRejectionRatePercent: 50,
      lifecycleCounts: [{ key: "production", label: "Production", count: 2 }],
    },
  },
  metrics30d: null,
  slack: {
    channelId: "C1",
    channelName: "ext-fleet-mentoring-1",
    sqlitePath: "/tmp/x.sqlite",
    unavailableReason: null,
    latestHumanMessageAtIso: "2026-05-17T00:00:00.000Z",
    archiveUpdatedAtIso: "2026-05-17T00:00:00.000Z",
    archiveLooksStale: false,
    weeklyMessages: [],
    activeMembers: [
      {
        windowDays: 30,
        activeCount: 4,
        rosterCount: 10,
        activePercent: 40,
        rosterScope: "pod",
      },
    ],
    mentorReply: [
      {
        windowDays: 30,
        menteeStartedThreads: 5,
        mentorRepliedThreads: 4,
        replyRatePercent: 80,
      },
    ],
    computedAtIso: "2026-05-18T00:00:00.000Z",
  },
  slackLeaders: [
    {
      slackUserId: "U_MENTOR",
      email: "mentor@example.com",
      messageCount7d: 4,
      messageCount30d: 12,
      isMentor: true,
      slackDisplayNames: new Map([
        ["U_MENTOR", "Mentor One (@mentor1)"],
      ]),
    },
  ],
  coaching: {
    version: 1,
    savedAt: "2026-05-10T00:00:00.000Z",
    podName: "Pod Alpha",
    additionalContextPresent: false,
    result: {
      overview: "Strong throughput.",
      strengths: ["Consistent QA"],
      coachingPriorities: [
        {
          theme: "Clarity",
          observation: "Some rejections on scope.",
          coachingActions: ["Pair on rubric"],
        },
      ],
      dataNote: "Slack present.",
    },
  },
  coachingGeneratedThisRun: false,
  coachingGenerateError: null,
};

describe("mentorship-cross-pod-context", () => {
  it("formats a pod block with metrics, slack leaders, and coaching", () => {
    const block = formatCrossPodPodBlock(basePod, new Map());
    expect(block).toContain("Pod Alpha");
    expect(block).toContain("Strong throughput");
    expect(block).toContain("Mentor One (@mentor1)");
    expect(block).toContain("Mentor reply");
  });

  it("builds fleet context with cross-pod slack leaders", () => {
    const block = buildMentorshipCrossPodContextBlock([basePod], new Map());
    expect(block).toContain("Fleet mentorship cross-pod");
    expect(block).toContain("Fleet-wide Slack activity leaders");
    expect(block).toContain("Pod Alpha");
  });
});
