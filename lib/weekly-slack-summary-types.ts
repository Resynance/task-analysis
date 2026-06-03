export type WeeklySlackSummaryChannelResult = {
  channelName: string;
  channelId: string;
  messageCountInWindow: number;
  uniqueAuthors: number;
  transcriptIncluded: number;
  transcriptTruncated: boolean;
  summaryMarkdown: string;
  error?: string;
};

export type WeeklySlackSummaryRunReport = {
  version: 1;
  windowDays: number;
  windowStartIso: string;
  windowEndIso: string;
  sqlitePath: string;
  archiveUpdatedAtIso: string | null;
  fetchedFromSlack: boolean;
  additionalContextPresent: boolean;
  channels: WeeklySlackSummaryChannelResult[];
};
