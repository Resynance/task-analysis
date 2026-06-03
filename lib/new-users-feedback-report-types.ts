import type { PromptScore } from "@/generated/prisma/enums";
import type { FeedbackQaOutcome } from "@/lib/feedback-qa-outcome";
import type { FeedbackPromptQualityRating } from "@/lib/feedback-prompt-quality-rating";
import type {
  NewUsersCohortSource,
  NewUsersReportBuildOptions,
} from "@/lib/new-users-report-types";
import type { NewUsersFeedbackReviewerStats } from "@/lib/new-users-feedback-reviewer-stats";
import type { RecentOnboardsProjectOption } from "@/lib/recent-onboards-analysis";
import type { ProjectFilter } from "@/lib/task-project";

export type { NewUsersFeedbackReviewerRow, NewUsersFeedbackReviewerStats } from "@/lib/new-users-feedback-reviewer-stats";

export type { NewUsersReportBuildOptions };

export type NewUsersFeedbackAggregate = {
  totalFeedback: number;
  approved: number;
  rejected: number;
  unknown: number;
  top10: number;
  bottom10: number;
  writersWithFeedback: number;
  tasksWithFeedback: number;
  byLifecycle: Array<{ key: string; count: number }>;
};

export type NewUsersFeedbackWriterRow = {
  userId: string | null;
  email: string;
  displayName: string;
  dateJoinedLabel: string | null;
  dateJoinedIso: string | null;
  daysSinceJoin: number | null;
  userKey: string | null;
  encodedUserKey: string | null;
  tasksAllStatuses: number;
  feedbackReceivedCount: number;
  tasksWithFeedbackCount: number;
};

export type NewUsersFeedbackItem = {
  id: string;
  feedbackBody: string;
  createdAtIso: string;
  sourceCreatedAtIso: string | null;
  writerEmail: string;
  writerName: string;
  writerUserKey: string | null;
  writerEncodedUserKey: string | null;
  writerDaysSinceJoin: number | null;
  reviewerLabel: string;
  taskKey: string | null;
  promptId: string;
  projectKey: string;
  envKey: string | null;
  lifecycleStatus: string | null;
  promptScore: PromptScore | null;
  qaOutcome: FeedbackQaOutcome;
  rejectionReasonLabel: string | null;
  promptQualityRating: FeedbackPromptQualityRating | null;
};

export type NewUsersFeedbackReport = {
  maxJoinDays: number;
  projectFilter: ProjectFilter;
  projectOptions: RecentOnboardsProjectOption[];
  cohortSource: NewUsersCohortSource;
  fleetExportRelativePath: string;
  fleetExportExists: boolean;
  fleetExportMemberCount: number;
  onboardCsvRelativePath: string;
  onboardCsvExists: boolean;
  onboardEmailCount: number;
  cohortUserCount: number;
  cohortWithoutJoinDate: number;
  users: NewUsersFeedbackWriterRow[];
  items: NewUsersFeedbackItem[];
  aggregate: NewUsersFeedbackAggregate;
  reviewerStats: NewUsersFeedbackReviewerStats;
};
