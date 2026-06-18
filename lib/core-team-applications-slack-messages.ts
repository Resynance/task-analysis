import Database from "better-sqlite3";
import { normalizeManualSlackUserIds } from "@/lib/core-team-applications-slack-user-ids";
import {
  CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES,
} from "@/lib/core-team-applications-slack-channels";
import { computeApplicantSlackSnapshot } from "@/lib/core-team-applications-slack-stats";
import { resolveCoreTeamApplicationsSlackSqlitePath } from "@/lib/core-team-applications-slackdump";
import type { CoreTeamApplicantSlackChannelActivity } from "@/lib/core-team-applications-shared";
import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";
import { resolveSlackdumpSqlitePath } from "@/lib/slackdump-mentoring-export";
import {
  queryChannelMessagesWithText,
  type WeeklySlackMessageRow,
} from "@/lib/weekly-slack-summary-messages";

export type ApplicantSlackChannelMessages = {
  channelName: string;
  messages: Array<{
    ts: number;
    text: string;
    isReply: boolean;
  }>;
};

export type CollectApplicantSlackMessagesResult = {
  channels: ApplicantSlackChannelMessages[];
  messageCount: number;
  responseCount: number;
};

function isThreadReply(message: WeeklySlackMessageRow): boolean {
  if (message.parentId != null) return true;
  if (!message.threadTs) return false;
  const threadTs = Number.parseFloat(message.threadTs);
  if (!Number.isFinite(threadTs)) return false;
  return Math.abs(threadTs - message.ts) > 0.0001;
}

function shortChannelLabel(channelName: string): string {
  return channelName.replace(/^ext-fleet-/i, "");
}

function collectFromMatchedChannels(
  db: SqliteQuery,
  channels: CoreTeamApplicantSlackChannelActivity[],
): ApplicantSlackChannelMessages[] {
  const out: ApplicantSlackChannelMessages[] = [];

  for (const channel of channels) {
    if (channel.unavailableReason || !channel.channelId) continue;
    const slackIds = new Set(channel.matchedSlackUserIds.map((id) => id.toUpperCase()));
    if (slackIds.size === 0) continue;

    const raw = queryChannelMessagesWithText(db, channel.channelId);
    const messages: ApplicantSlackChannelMessages["messages"] = [];
    for (const row of raw) {
      if (!slackIds.has(row.userId.toUpperCase())) continue;
      const isReply = isThreadReply(row);
      messages.push({
        ts: row.ts,
        text: row.text,
        isReply,
      });
    }
    if (messages.length === 0) continue;
    out.push({ channelName: channel.channelName, messages });
  }

  return out;
}

export function collectApplicantSlackMessages(input: {
  userId: string;
  email: string | null;
  displayName: string;
  slackUserIds?: string[] | null;
  projectRoot?: string;
}): CollectApplicantSlackMessagesResult {
  const snapshot = computeApplicantSlackSnapshot({
    userId: input.userId,
    email: input.email,
    displayName: input.displayName,
    slackUserIds: normalizeManualSlackUserIds(input.slackUserIds),
    projectRoot: input.projectRoot,
  });

  const coreSqlitePath = resolveCoreTeamApplicationsSlackSqlitePath({
    projectRoot: input.projectRoot,
  });
  if (!coreSqlitePath) {
    return { channels: [], messageCount: 0, responseCount: 0 };
  }

  const channels: ApplicantSlackChannelMessages[] = [];

  const coreDb = new Database(coreSqlitePath, { readonly: true });
  try {
    const fixedMatched = snapshot.fixedChannels.filter(
      (channel) => !channel.unavailableReason && channel.channelId,
    );
    channels.push(...collectFromMatchedChannels(coreDb, fixedMatched));
  } finally {
    coreDb.close();
  }

  try {
    const mentorshipSqlite = resolveSlackdumpSqlitePath({ projectRoot: input.projectRoot });
    const mentorshipDb = new Database(mentorshipSqlite, { readonly: true });
    try {
      const mentorshipMatched = snapshot.mentorshipChannels.filter(
        (channel) => !channel.unavailableReason && channel.channelId,
      );
      channels.push(...collectFromMatchedChannels(mentorshipDb, mentorshipMatched));
    } finally {
      mentorshipDb.close();
    }
  } catch {
    // Mentorship archive optional; designer-channel messages may still be present.
  }

  let messageCount = 0;
  let responseCount = 0;
  for (const channel of channels) {
    for (const message of channel.messages) {
      if (message.isReply) responseCount += 1;
      else messageCount += 1;
    }
  }

  return { channels, messageCount, responseCount };
}

export function filterApplicantSlackMessagesToWindow(
  collected: CollectApplicantSlackMessagesResult,
  sinceSec: number,
  untilSec: number,
): CollectApplicantSlackMessagesResult {
  const channels: ApplicantSlackChannelMessages[] = [];
  let messageCount = 0;
  let responseCount = 0;

  for (const channel of collected.channels) {
    const messages = channel.messages.filter(
      (message) => message.ts >= sinceSec && message.ts <= untilSec,
    );
    if (messages.length === 0) continue;
    channels.push({ channelName: channel.channelName, messages });
    for (const message of messages) {
      if (message.isReply) responseCount += 1;
      else messageCount += 1;
    }
  }

  return { channels, messageCount, responseCount };
}

export type FormatApplicantSlackTranscriptResult = {
  transcript: string;
  truncated: boolean;
  includedMessageCount: number;
};

const MAX_MESSAGES_PER_CHANNEL = 80;
const MAX_TOTAL_MESSAGES = 220;
const MAX_TRANSCRIPT_CHARS = 14_000;

export function formatApplicantSlackTranscript(
  channels: ApplicantSlackChannelMessages[],
  displayName: string,
): FormatApplicantSlackTranscriptResult {
  const lines: string[] = [];
  let includedMessageCount = 0;
  let truncated = false;

  for (const channel of channels) {
    const sorted = [...channel.messages].sort((a, b) => a.ts - b.ts);
    const slice =
      sorted.length > MAX_MESSAGES_PER_CHANNEL
        ? sorted.slice(-MAX_MESSAGES_PER_CHANNEL)
        : sorted;
    if (slice.length < sorted.length) truncated = true;

    lines.push(`### #${shortChannelLabel(channel.channelName)}`);
    for (const message of slice) {
      if (includedMessageCount >= MAX_TOTAL_MESSAGES) {
        truncated = true;
        break;
      }
      const when = new Date(message.ts * 1000).toISOString().replace("T", " ").slice(0, 16);
      const kind = message.isReply ? "reply" : "post";
      let body = message.text.replace(/\s+/g, " ").trim();
      if (body.length > 500) body = `${body.slice(0, 500)}…`;
      lines.push(`[${when} UTC] ${displayName} (${kind}): ${body}`);
      includedMessageCount += 1;
    }
    if (includedMessageCount >= MAX_TOTAL_MESSAGES) break;
    lines.push("");
  }

  let transcript = lines.join("\n").trim();
  if (transcript.length > MAX_TRANSCRIPT_CHARS) {
    transcript = `${transcript.slice(0, MAX_TRANSCRIPT_CHARS)}\n\n[Transcript truncated for model context.]`;
    truncated = true;
  }

  return { transcript, truncated, includedMessageCount };
}

/** Channels scanned for core team designer Slack archives (for tests/docs). */
export const CORE_TEAM_DESIGNER_SLACK_CHANNELS = CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES;
