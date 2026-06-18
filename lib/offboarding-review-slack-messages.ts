import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";
import type { WeeklySlackMessageRow } from "@/lib/weekly-slack-summary-messages";
import { enrichSlackMessageText } from "@/lib/writer-quality-analysis-messages";

const HUMAN_SUBTYPES = new Set([
  "",
  "thread_broadcast",
  "file_share",
  "file_comment",
]);

export type OffboardingSlackMessageReaction = {
  name: string;
  count: number;
  users: string[];
};

export type OffboardingSlackChannelMessage = {
  id: number;
  ts: number;
  tsRaw: string;
  userId: string;
  text: string;
  threadTs: string | null;
  parentId: number | null;
  reactions: OffboardingSlackMessageReaction[];
};

const CHANNEL_MESSAGES_WITH_REACTIONS_SQL = `
WITH ranked AS (
  SELECT
    m.ID AS message_id,
    m.TS AS ts,
    m.TXT AS text,
    m.THREAD_TS AS thread_ts,
    m.PARENT_ID AS parent_id,
    CAST(m.DATA AS TEXT) AS data_json,
    json_extract(CAST(m.DATA AS TEXT), '$.user') AS user_id,
    json_extract(CAST(m.DATA AS TEXT), '$.subtype') AS subtype,
    ROW_NUMBER() OVER (PARTITION BY m.ID ORDER BY m.CHUNK_ID DESC) AS rn
  FROM MESSAGE m
  INNER JOIN CHUNK ch ON m.CHUNK_ID = ch.ID
  WHERE ch.TYPE_ID IN (0, 1)
    AND m.CHANNEL_ID = @channelId
)
SELECT message_id, ts, text, thread_ts, parent_id, user_id, subtype, data_json
FROM ranked
WHERE rn = 1
ORDER BY CAST(ts AS REAL) ASC
`;

function parseSlackTs(ts: string): number {
  const n = Number.parseFloat(ts);
  return Number.isFinite(n) ? n : 0;
}

function isHumanMessage(subtype: string | null): boolean {
  const s = (subtype ?? "").trim().toLowerCase();
  return HUMAN_SUBTYPES.has(s);
}

function parseReactionsFromMessageJson(dataJson: string | null): OffboardingSlackMessageReaction[] {
  if (!dataJson?.trim()) return [];
  try {
    const parsed = JSON.parse(dataJson) as {
      reactions?: Array<{
        name?: string;
        count?: number;
        users?: string[];
      }>;
    };
    const reactions = parsed.reactions;
    if (!Array.isArray(reactions)) return [];
    const out: OffboardingSlackMessageReaction[] = [];
    for (const reaction of reactions) {
      const name = reaction.name?.trim();
      if (!name) continue;
      const users = Array.isArray(reaction.users)
        ? reaction.users.filter((id): id is string => typeof id === "string" && !!id.trim())
        : [];
      const count =
        typeof reaction.count === "number" && reaction.count > 0
          ? reaction.count
          : users.length;
      out.push({ name, count, users });
    }
    return out;
  } catch {
    return [];
  }
}

export function queryOffboardingSlackChannelMessages(
  db: SqliteQuery,
  channelId: string,
): OffboardingSlackChannelMessage[] {
  const raw = db.prepare(CHANNEL_MESSAGES_WITH_REACTIONS_SQL).all({
    channelId,
  }) as Array<{
    message_id: number;
    ts: string;
    text: string | null;
    thread_ts: string | null;
    parent_id: number | null;
    user_id: string | null;
    subtype: string | null;
    data_json: string | null;
  }>;

  const out: OffboardingSlackChannelMessage[] = [];
  for (const row of raw) {
    if (!isHumanMessage(row.subtype)) continue;
    const userId = row.user_id?.trim();
    if (!userId) continue;
    out.push({
      id: row.message_id,
      ts: parseSlackTs(row.ts),
      tsRaw: row.ts.trim(),
      userId: userId.toUpperCase(),
      text: enrichSlackMessageText(row.text?.trim() ?? "", row.data_json),
      threadTs: row.thread_ts?.trim() || null,
      parentId: row.parent_id,
      reactions: parseReactionsFromMessageJson(row.data_json),
    });
  }
  return out;
}

export function offboardingSlackMessageToWeeklyRow(
  msg: OffboardingSlackChannelMessage,
): WeeklySlackMessageRow | null {
  const text = msg.text.trim();
  if (!text) return null;
  return {
    id: msg.id,
    ts: msg.ts,
    tsRaw: msg.tsRaw,
    userId: msg.userId,
    text,
    threadTs: msg.threadTs,
    parentId: msg.parentId,
  };
}

export function offboardingSlackMessagesForThreadSearch(
  messages: OffboardingSlackChannelMessage[],
): WeeklySlackMessageRow[] {
  const out: WeeklySlackMessageRow[] = [];
  for (const msg of messages) {
    const row = offboardingSlackMessageToWeeklyRow(msg);
    if (row) out.push(row);
  }
  return out;
}
