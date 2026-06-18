import type { CoreTeamInterestSurveyResponse } from "@/lib/core-team-applications-interest-survey-types";
import type {
  CoreTeamApplicationsShortlistStatus,
  CoreTeamShortlistEntry,
} from "@/lib/core-team-applications-shortlist-types";

export type CoreTeamApplicantLookupMatch = {
  userId: string;
  displayName: string;
  email: string | null;
  source: "local" | "fleet";
};

export type CoreTeamApplicantTasksSnapshot = {
  fetchedAtIso: string | null;
  taskCount: number | null;
  ingestedCount: number | null;
  missingCount: number | null;
};

export type CoreTeamApplicantFeedbackSnapshot = {
  fetchedAtIso: string | null;
  feedbackCount: number | null;
  ingestedCount: number | null;
  missingCount: number | null;
  approvedCount: number | null;
  rejectedCount: number | null;
};

export type CoreTeamApplicantSlackChannelActivity = {
  channelName: string;
  channelId: string | null;
  /** Top-level posts (not thread replies). */
  messageCount: number;
  /** Thread replies. */
  responseCount: number;
  matchedSlackUserIds: string[];
  unavailableReason: string | null;
};

export type CoreTeamApplicantSlackSnapshot = {
  computedAtIso: string | null;
  unavailableReason: string | null;
  fixedChannels: CoreTeamApplicantSlackChannelActivity[];
  mentorshipChannels: CoreTeamApplicantSlackChannelActivity[];
};

export type CoreTeamApplicantSlackEngagementGrade =
  | "excellent"
  | "good"
  | "mixed"
  | "limited"
  | "insufficient_data";

export function slackEngagementGradeLabel(
  grade: CoreTeamApplicantSlackEngagementGrade,
): string {
  switch (grade) {
    case "excellent":
      return "Excellent";
    case "good":
      return "Good";
    case "mixed":
      return "Mixed";
    case "limited":
      return "Limited";
    case "insufficient_data":
      return "Insufficient data";
  }
}

export type CoreTeamApplicantSlackEngagementAnalysis = {
  analyzedAtIso: string;
  helpfulnessGrade: CoreTeamApplicantSlackEngagementGrade;
  engagementGrade: CoreTeamApplicantSlackEngagementGrade;
  helpfulnessSummary: string;
  engagementSummary: string;
  strengths: string[];
  concerns: string[];
  notableExamples: string[];
  dataNote: string;
  messageStats: {
    channelCount: number;
    messageCount: number;
    responseCount: number;
    transcriptMessageCount: number;
    transcriptTruncated: boolean;
  };
};

export type CoreTeamApplicant = {
  userId: string;
  displayName: string;
  email: string | null;
  notes: string | null;
  /** Manual Slack member ids used for channel activity matching. */
  slackUserIds: string[];
  addedAtIso: string;
  fleetExpertUrl: string | null;
  tasks: CoreTeamApplicantTasksSnapshot;
  feedback: CoreTeamApplicantFeedbackSnapshot;
  slack: CoreTeamApplicantSlackSnapshot;
  slackEngagement: CoreTeamApplicantSlackEngagementAnalysis | null;
  /** Interest application survey/test responses, matched by email. */
  interestSurvey: CoreTeamInterestSurveyResponse | null;
  /** Shortlist scoring and notes, matched by email. */
  shortlist: CoreTeamShortlistEntry | null;
};

export type CoreTeamApplicantInterestSurvey = CoreTeamInterestSurveyResponse;

export type CoreTeamApplicationsInterestSurveyStatus = {
  responsesFilePath: string;
  responsesFileExists: boolean;
  responseCount: number;
  updatedAtIso: string | null;
  defaultCsvPath: string;
  defaultCsvExists: boolean;
};

export type CoreTeamApplicationsDashboard = {
  applicants: CoreTeamApplicant[];
  applicantsFilePath: string;
  applicantsFileExists: boolean;
  interestSurvey: CoreTeamApplicationsInterestSurveyStatus;
  shortlist: CoreTeamApplicationsShortlistStatus;
  slackArchive: import("@/lib/core-team-applications-slackdump").CoreTeamApplicationsSlackArchiveStatus;
};

export type CoreTeamApplicantFetchDataResult = {
  userId: string;
  tasks: CoreTeamApplicantTasksSnapshot & { fleetExpertUrl: string | null };
  feedback: CoreTeamApplicantFeedbackSnapshot & { fleetExpertUrl: string | null };
};
