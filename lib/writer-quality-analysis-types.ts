import type { PromptScore } from "@/generated/prisma/enums";

export type WriterQualityTaskRow = {
  id: string;
  sourceKey: string | null;
  projectKey: string;
  envKey: string | null;
  envLabel: string;
  score: PromptScore | null;
  lifecycleStatus: string | null;
  lifecycleLabel: string;
  createdAtIso: string;
  sourceCreatedIso: string | null;
};

export type WriterQualityFlaggedWriter = {
  key: string;
  displayLabel: string;
  email: string | null;
  userId: string | null;
  userKey: string | null;
  encodedUserKey: string | null;
  matchedInUsersJson: boolean;
  flagCount: number;
  latestFlagIso: string | null;
  slackMentions: string[];
  flagEvents: Array<{
    tsIso: string;
    textExcerpt: string;
  }>;
  tasksLast7Days: WriterQualityTaskRow[];
  taskCountLast7Days: number;
};

export type WriterQualityAnalysisReport = {
  channelName: string;
  windowDays: number;
  windowStartIso: string;
  windowEndIso: string;
  generatedAtIso: string;
  sqlitePath: string | null;
  archiveUpdatedAtIso: string | null;
  messageCountInWindow: number;
  alertMessageCount: number;
  flaggedWriters: WriterQualityFlaggedWriter[];
  unmatchedFlagCount: number;
};
