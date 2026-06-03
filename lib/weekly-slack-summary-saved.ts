import { z } from "zod";
import type { WeeklySlackSummaryRunReport } from "@/lib/weekly-slack-summary-types";

const channelResultSchema = z.object({
  channelName: z.string(),
  channelId: z.string(),
  messageCountInWindow: z.number(),
  uniqueAuthors: z.number(),
  transcriptIncluded: z.number(),
  transcriptTruncated: z.boolean(),
  summaryMarkdown: z.string(),
  error: z.string().optional(),
});

export const weeklySlackSummaryRunReportSchema = z.object({
  version: z.literal(1),
  windowDays: z.number(),
  windowStartIso: z.string(),
  windowEndIso: z.string(),
  sqlitePath: z.string(),
  archiveUpdatedAtIso: z.string().nullable(),
  fetchedFromSlack: z.boolean(),
  additionalContextPresent: z.boolean(),
  channels: z.array(channelResultSchema),
});

export function parseWeeklySlackSummaryRunReport(
  json: unknown,
): WeeklySlackSummaryRunReport | null {
  const parsed = weeklySlackSummaryRunReportSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}
