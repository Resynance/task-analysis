import {
  sqliteLikePattern,
  type SqliteQuery,
} from "@/lib/slackdump-mentoring-export";

export type ChannelMentorParseResult = {
  channelId: string;
  channelName: string;
  mentorSlackUserIds: string[];
  source: string;
};

type ChannelMessage = { text: string | null };

/** Slack user mention: `<@U123>` or `<@U123|display>`. */
export const SLACK_USER_MENTION_RE = /<@([UW][A-Z0-9]+)(?:\|[^>]+)?>/gi;

export function extractSlackUserMentions(text: string): string[] {
  const ids = new Set<string>();
  const re = new RegExp(SLACK_USER_MENTION_RE.source, "gi");
  for (const match of text.matchAll(re)) {
    const id = match[1]?.trim();
    if (id) ids.add(id.toUpperCase());
  }
  return [...ids];
}

/**
 * Parse mentor Slack user ids from early channel messages (e.g. `mentors:` blocks,
 * welcome posts that introduce mentors).
 */
export function parseMentorSlackUserIdsFromMessages(
  messages: ChannelMessage[],
): { mentorIds: string[]; source: string } | null {
  const texts = messages
    .map((m) => m.text?.trim())
    .filter((t): t is string => Boolean(t));

  for (const text of texts) {
    if (/^mentors:\s*/im.test(text) || /\nmentors:\s*/i.test(text)) {
      const mentorIds = extractSlackUserMentions(text);
      if (mentorIds.length > 0) {
        return { mentorIds, source: "mentors-block" };
      }
    }
  }

  for (const text of texts) {
    const intro = text.match(
      /introduce your mentors[,:]\s*(.+?)(?:\s+alongside\b|\s+and the rest\b|The goal of this)/is,
    );
    if (intro) {
      const mentorIds = extractSlackUserMentions(intro[1]!);
      if (mentorIds.length > 0) {
        return { mentorIds, source: "introduce-mentors" };
      }
    }
  }

  for (const text of texts) {
    if (/assigned mentorship team/i.test(text)) {
      const mentorIds = extractSlackUserMentions(text);
      if (mentorIds.length > 0) {
        return { mentorIds, source: "assigned-mentorship-team" };
      }
    }
  }

  for (const text of texts) {
    if (
      /one of your mentors/i.test(text) ||
      /will be one of your mentors/i.test(text)
    ) {
      const mentorIds = extractSlackUserMentions(text);
      if (mentorIds.length > 0) {
        return { mentorIds, source: "mentor-self-intro" };
      }
    }
  }

  for (const text of texts) {
    if (
      /welcome to your mentorship pod/i.test(text) &&
      /mentors/i.test(text)
    ) {
      const slice = text.match(
        /mentors[,:]\s*(.+?)(?:\.|alongside|The goal)/is,
      );
      if (slice) {
        const mentorIds = extractSlackUserMentions(slice[1]!);
        if (mentorIds.length > 0) {
          return { mentorIds, source: "welcome-mentors" };
        }
      }
    }
  }

  return null;
}

const MENTORING_TOP_LEVEL_MESSAGES_SQL = `
WITH ranked AS (
  SELECT
    m.CHANNEL_ID AS channel_id,
    c.NAME AS channel_name,
    m.ID AS message_id,
    m.TXT AS text,
    ROW_NUMBER() OVER (PARTITION BY m.CHANNEL_ID, m.ID ORDER BY m.CHUNK_ID DESC) AS rn
  FROM MESSAGE m
  INNER JOIN CHUNK ch ON m.CHUNK_ID = ch.ID
  INNER JOIN CHANNEL c ON c.ID = m.CHANNEL_ID
  INNER JOIN (
    SELECT ID AS channel_id, MAX(CHUNK_ID) AS mx
    FROM CHANNEL
    GROUP BY ID
  ) lc ON c.ID = lc.channel_id AND c.CHUNK_ID = lc.mx
  WHERE ch.TYPE_ID IN (0, 1)
    AND m.PARENT_ID IS NULL
    AND LOWER(COALESCE(c.NAME, '')) LIKE @pattern ESCAPE '\\'
)
SELECT channel_id, channel_name, message_id, text
FROM ranked
WHERE rn = 1
ORDER BY channel_id, message_id ASC
`;

export function queryMentoringChannelMentorsFromMessages(
  db: SqliteQuery,
  pattern = "mentoring",
  options?: { maxMessagesPerChannel?: number },
): ChannelMentorParseResult[] {
  const like = sqliteLikePattern(pattern);
  const maxMessages = options?.maxMessagesPerChannel ?? 80;

  const raw = db.prepare(MENTORING_TOP_LEVEL_MESSAGES_SQL).all({
    pattern: like,
  }) as Array<{
    channel_id: string;
    channel_name: string | null;
    message_id: number;
    text: string | null;
  }>;

  const byChannel = new Map<
    string,
    { channelName: string; messages: ChannelMessage[] }
  >();

  for (const row of raw) {
    const entry = byChannel.get(row.channel_id) ?? {
      channelName: row.channel_name ?? row.channel_id,
      messages: [],
    };
    if (entry.messages.length < maxMessages) {
      entry.messages.push({ text: row.text });
    }
    byChannel.set(row.channel_id, entry);
  }

  const results: ChannelMentorParseResult[] = [];
  for (const [channelId, { channelName, messages }] of byChannel) {
    const parsed = parseMentorSlackUserIdsFromMessages(messages);
    if (!parsed) continue;
    results.push({
      channelId,
      channelName,
      mentorSlackUserIds: parsed.mentorIds,
      source: parsed.source,
    });
  }

  return results.sort((a, b) =>
    a.channelName.localeCompare(b.channelName),
  );
}

export function mentorSlackIdsByChannelMap(
  results: ChannelMentorParseResult[],
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const r of results) {
    map.set(
      r.channelId,
      new Set(r.mentorSlackUserIds.map((id) => id.toLowerCase())),
    );
  }
  return map;
}
