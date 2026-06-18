import "server-only";

import { loadCoreTeamApplicantRecords } from "@/lib/core-team-applications-applicants";
import { coreTeamApplicantFromRecord } from "@/lib/core-team-applications";
import type { CoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-shared";
import { loadCoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-slack-engagement-store";
import { loadCoreTeamInterestSurveyForApplicant } from "@/lib/core-team-applications-interest-survey";
import type { CoreTeamInterestSurveyResponse } from "@/lib/core-team-applications-interest-survey-types";
import { loadCoreTeamShortlistForApplicant } from "@/lib/core-team-applications-shortlist";
import type { CoreTeamShortlistEntry } from "@/lib/core-team-applications-shortlist-types";
import { fetchRevisionCountsFromFleet } from "@/lib/discarded-task-writers-revisions-server";
import { loadOffboardingFleetFeedbackFile } from "@/lib/offboarding-review-fleet-feedback";
import { loadOffboardingFleetTasksFile } from "@/lib/offboarding-review-fleet-tasks";
import { fleetExpertDashboardUrl } from "@/lib/offboarding-review-fleet-tasks";
import { isProductionTaskLifecycleStatus } from "@/lib/task-lifecycle";

export type CoreTeamApplicantReportPdfSlackChannel = {
  channelName: string;
  messageCount: number;
  responseCount: number;
};

export type CoreTeamApplicantReportPdfInput = {
  generatedAtIso: string;
  user: {
    userId: string;
    displayName: string;
    email: string | null;
    fleetExpertUrl: string | null;
  };
  tasks: {
    fetchedAtIso: string | null;
    total: number | null;
    inProduction: number | null;
    averageRevisionCount: number | null;
    revisionStatsNote: string | null;
  };
  feedback: {
    fetchedAtIso: string | null;
    total: number | null;
    accepted: number | null;
    rejected: number | null;
    rejectionPercent: number | null;
  };
  slack: {
    computedAtIso: string | null;
    designerChannels: CoreTeamApplicantReportPdfSlackChannel[];
    mentorshipChannels: CoreTeamApplicantReportPdfSlackChannel[];
    manualSlackUserIds: string[];
  };
  slackEngagement: CoreTeamApplicantSlackEngagementAnalysis | null;
  interestSurvey: CoreTeamInterestSurveyResponse | null;
  shortlist: CoreTeamShortlistEntry | null;
};

function averageRevisionCount(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, value) => acc + value, 0);
  return Math.round((sum / values.length) * 10) / 10;
}

function matchedSlackChannels(
  channels: Array<{
    channelName: string;
    messageCount: number;
    responseCount: number;
    unavailableReason: string | null;
  }>,
): CoreTeamApplicantReportPdfSlackChannel[] {
  return channels
    .filter((channel) => !channel.unavailableReason)
    .map((channel) => ({
      channelName: channel.channelName,
      messageCount: channel.messageCount,
      responseCount: channel.responseCount,
    }));
}

export async function loadCoreTeamApplicantReportPdfInput(input: {
  userId: string;
  cookie?: string | null;
}): Promise<CoreTeamApplicantReportPdfInput> {
  const record = loadCoreTeamApplicantRecords().find(
    (row) => row.userId.trim().toLowerCase() === input.userId.trim().toLowerCase(),
  );
  if (!record) {
    throw new Error("Applicant not found on dashboard.");
  }

  const applicant = coreTeamApplicantFromRecord(record);
  const tasksFile = loadOffboardingFleetTasksFile(record.userId);
  const feedbackFile = loadOffboardingFleetFeedbackFile(record.userId);

  let averageRevision: number | null = null;
  let revisionStatsNote: string | null = null;

  if (tasksFile && tasksFile.tasks.length > 0) {
    const cookie = input.cookie?.trim();
    if (cookie) {
      try {
        const revisionCounts = await fetchRevisionCountsFromFleet(
          cookie,
          tasksFile.tasks.map((task) => task.id),
        );
        const values = tasksFile.tasks
          .map((task) => revisionCounts.get(task.id.trim().toLowerCase()))
          .filter((value): value is number => value != null && Number.isFinite(value));
        averageRevision = averageRevisionCount(values);
        if (values.length < tasksFile.tasks.length) {
          revisionStatsNote =
            "Revision counts use Fleet version numbers where available; some tasks had no version data.";
        }
      } catch {
        revisionStatsNote =
          "Could not load revision counts from Fleet. Run npm run fleet:login and try again.";
      }
    } else {
      revisionStatsNote =
        "Revision counts require a Fleet session (npm run fleet:login).";
    }
  }

  const inProduction =
    tasksFile == null
      ? null
      : tasksFile.tasks.filter((task) =>
          isProductionTaskLifecycleStatus(task.task_lifecycle_status),
        ).length;

  const feedbackTotal = feedbackFile?.feedbackCount ?? null;
  const accepted = feedbackFile?.approvedCount ?? null;
  const rejected = feedbackFile?.rejectedCount ?? null;
  const rejectionPercent =
    feedbackTotal != null && feedbackTotal > 0 && rejected != null
      ? Math.round((rejected / feedbackTotal) * 1000) / 10
      : feedbackTotal === 0
        ? 0
        : null;

  let fleetExpertUrl: string | null = null;
  try {
    fleetExpertUrl = fleetExpertDashboardUrl(record.userId);
  } catch {
    fleetExpertUrl = applicant.fleetExpertUrl;
  }

  return {
    generatedAtIso: new Date().toISOString(),
    user: {
      userId: record.userId,
      displayName: record.displayName,
      email: record.email,
      fleetExpertUrl,
    },
    tasks: {
      fetchedAtIso: tasksFile?.fetchedAtIso ?? null,
      total: tasksFile?.taskCount ?? null,
      inProduction,
      averageRevisionCount: averageRevision,
      revisionStatsNote,
    },
    feedback: {
      fetchedAtIso: feedbackFile?.fetchedAtIso ?? null,
      total: feedbackTotal,
      accepted,
      rejected,
      rejectionPercent,
    },
    slack: {
      computedAtIso: applicant.slack.computedAtIso,
      designerChannels: matchedSlackChannels(applicant.slack.fixedChannels),
      mentorshipChannels: matchedSlackChannels(applicant.slack.mentorshipChannels),
      manualSlackUserIds: applicant.slackUserIds,
    },
    slackEngagement:
      applicant.slackEngagement ??
      loadCoreTeamApplicantSlackEngagementAnalysis(record.userId),
    interestSurvey: loadCoreTeamInterestSurveyForApplicant({ email: record.email }),
    shortlist: loadCoreTeamShortlistForApplicant({ email: record.email }),
  };
}
