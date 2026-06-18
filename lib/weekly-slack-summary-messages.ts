import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";

const HUMAN_SUBTYPES = new Set([
  "",
  "thread_broadcast",
  "file_share",
  "file_comment",
]);

export type WeeklySlackMessageRow = {
  id: number;
  ts: number;
  /** Raw Slack ts string when available (preserves fractional seconds). */
  tsRaw?: string;
  userId: string;
  text: string;
  threadTs: string | null;
  parentId: number | null;
};

const CHANNEL_MESSAGES_SQL = `
WITH ranked AS (
  SELECT
    m.ID AS message_id,
    m.TS AS ts,
    m.TXT AS text,
    m.THREAD_TS AS thread_ts,
    m.PARENT_ID AS parent_id,
    json_extract(CAST(m.DATA AS TEXT), '$.user') AS user_id,
    json_extract(CAST(m.DATA AS TEXT), '$.subtype') AS subtype,
    ROW_NUMBER() OVER (PARTITION BY m.ID ORDER BY m.CHUNK_ID DESC) AS rn
  FROM MESSAGE m
  INNER JOIN CHUNK ch ON m.CHUNK_ID = ch.ID
  WHERE ch.TYPE_ID IN (0, 1)
    AND m.CHANNEL_ID = @channelId
)
SELECT message_id, ts, text, thread_ts, parent_id, user_id, subtype
FROM ranked
WHERE rn = 1
ORDER BY CAST(ts AS REAL) ASC
`;

export { loadSlackUserDisplayNames } from "@/lib/mentorship-slack-users";

function parseSlackTs(ts: string): number {
  const n = Number.parseFloat(ts);
  return Number.isFinite(n) ? n : 0;
}

function isHumanMessage(subtype: string | null): boolean {
  const s = (subtype ?? "").trim().toLowerCase();
  return HUMAN_SUBTYPES.has(s);
}

export function filterMessagesInWindow(
  messages: WeeklySlackMessageRow[],
  sinceSec: number,
  untilSec: number,
): WeeklySlackMessageRow[] {
  return messages.filter((m) => m.ts >= sinceSec && m.ts <= untilSec);
}

const CHANNEL_MAX_TS_SQL = `
SELECT MAX(CAST(m.TS AS REAL)) AS max_ts
FROM MESSAGE m
INNER JOIN CHUNK ch ON m.CHUNK_ID = ch.ID
WHERE ch.TYPE_ID IN (0, 1)
  AND m.CHANNEL_ID = @channelId
`;

export function queryChannelMaxTs(db: SqliteQuery, channelId: string): number {
  const row = db.prepare(CHANNEL_MAX_TS_SQL).get({ channelId }) as
    | { max_ts: number | null }
    | undefined;
  const n = row?.max_ts;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

export function queryChannelMessagesWithText(
  db: SqliteQuery,
  channelId: string,
): WeeklySlackMessageRow[] {
  const raw = db.prepare(CHANNEL_MESSAGES_SQL).all({
    channelId,
  }) as Array<{
    message_id: number;
    ts: string;
    text: string | null;
    thread_ts: string | null;
    parent_id: number | null;
    user_id: string | null;
    subtype: string | null;
  }>;

  const out: WeeklySlackMessageRow[] = [];
  for (const r of raw) {
    if (!isHumanMessage(r.subtype)) continue;
    const userId = r.user_id?.trim();
    if (!userId) continue;
    const text = r.text?.trim() ?? "";
    if (!text) continue;
    out.push({
      id: r.message_id,
      ts: parseSlackTs(r.ts),
      userId: userId.toUpperCase(),
      text,
      threadTs: r.thread_ts?.trim() || null,
      parentId: r.parent_id,
    });
  }
  return out;
}

export type FormatWeeklySlackTranscriptOptions = {
  maxMessages?: number;
  maxCharsPerMessage?: number;
};

export function formatWeeklySlackTranscript(
  messages: WeeklySlackMessageRow[],
  userLabels: Map<string, string>,
  options?: FormatWeeklySlackTranscriptOptions,
): { transcript: string; truncated: boolean; includedCount: number } {
  const maxMessages = options?.maxMessages ?? 450;
  const maxChars = options?.maxCharsPerMessage ?? 600;
  const slice =
    messages.length > maxMessages ? messages.slice(-maxMessages) : messages;
  const truncated = slice.length < messages.length;

  const lines: string[] = [];
  for (const m of slice) {
    const when = new Date(m.ts * 1000).toISOString().replace("T", " ").slice(0, 16);
    const who = userLabels.get(m.userId) ?? m.userId;
    let body = m.text.replace(/\s+/g, " ").trim();
    if (body.length > maxChars) {
      body = `${body.slice(0, maxChars)}…`;
    }
    const thread =
      m.parentId != null || (m.threadTs && m.threadTs !== String(m.ts))
        ? " (thread)"
        : "";
    lines.push(`[${when} UTC] ${who}${thread}: ${body}`);
  }

  return {
    transcript: lines.join("\n"),
    truncated,
    includedCount: slice.length,
  };
}
