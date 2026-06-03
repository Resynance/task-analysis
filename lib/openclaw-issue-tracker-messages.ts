import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";
import type { WeeklySlackMessageRow } from "@/lib/weekly-slack-summary-messages";
import {
  filterMessagesInWindow,
  formatWeeklySlackTranscript,
  queryChannelMaxTs,
  queryChannelMessagesWithText,
} from "@/lib/weekly-slack-summary-messages";
import { loadSlackUserDisplayNamesEnriched } from "@/lib/mentorship-slack-users";

export {
  filterMessagesInWindow,
  formatWeeklySlackTranscript,
  queryChannelMaxTs,
  queryChannelMessagesWithText,
  loadSlackUserDisplayNamesEnriched,
};
export type { WeeklySlackMessageRow };

/** Messages strictly after `sinceTsExclusive` (Slack unix seconds). */
export function filterMessagesSince(
  messages: WeeklySlackMessageRow[],
  sinceTsExclusive: number,
): WeeklySlackMessageRow[] {
  if (sinceTsExclusive <= 0) return messages;
  return messages.filter((m) => m.ts > sinceTsExclusive);
}

export function maxMessageTs(messages: WeeklySlackMessageRow[]): number {
  let max = 0;
  for (const m of messages) {
    if (m.ts > max) max = m.ts;
  }
  return max;
}

export function queryChannelHumanMessageCount(
  db: SqliteQuery,
  channelId: string,
): number {
  return queryChannelMessagesWithText(db, channelId).length;
}
