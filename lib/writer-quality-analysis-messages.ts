import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";
import type { WeeklySlackMessageRow } from "@/lib/weekly-slack-summary-messages";

const EXCLUDED_SUBTYPES = new Set([
  "channel_join",
  "channel_leave",
  "channel_topic",
  "channel_purpose",
  "channel_name",
  "group_join",
  "group_leave",
]);

const WRITER_QUALITY_CHANNEL_MESSAGES_SQL = `
WITH ranked AS (
  SELECT
    m.ID AS message_id,
    m.TS AS ts,
    m.TXT AS text,
    m.THREAD_TS AS thread_ts,
    m.PARENT_ID AS parent_id,
    CAST(m.DATA AS TEXT) AS data_json,
    json_extract(CAST(m.DATA AS TEXT), '$.user') AS user_id,
    json_extract(CAST(m.DATA AS TEXT), '$.bot_id') AS bot_id,
    json_extract(CAST(m.DATA AS TEXT), '$.username') AS username,
    json_extract(CAST(m.DATA AS TEXT), '$.subtype') AS subtype,
    ROW_NUMBER() OVER (PARTITION BY m.ID ORDER BY m.CHUNK_ID DESC) AS rn
  FROM MESSAGE m
  INNER JOIN CHUNK ch ON m.CHUNK_ID = ch.ID
  WHERE ch.TYPE_ID IN (0, 1)
    AND m.CHANNEL_ID = @channelId
)
SELECT message_id, ts, text, thread_ts, parent_id, user_id, bot_id, username, subtype, data_json
FROM ranked
WHERE rn = 1
ORDER BY CAST(ts AS REAL) ASC
`;

function parseSlackTs(ts: string): number {
  const n = Number.parseFloat(ts);
  return Number.isFinite(n) ? n : 0;
}

function isIncludedMessage(subtype: string | null): boolean {
  const s = (subtype ?? "").trim().toLowerCase();
  return !EXCLUDED_SUBTYPES.has(s);
}

function collectRichTextElements(elements: unknown, parts: string[]): void {
  if (!Array.isArray(elements)) return;
  for (const el of elements) {
    if (!el || typeof el !== "object") continue;
    const record = el as Record<string, unknown>;
    const text = record.text;
    if (typeof text === "string" && text.trim()) parts.push(text);
    collectRichTextElements(record.elements, parts);
  }
}

function collectBlockText(block: unknown, parts: string[]): void {
  if (!block || typeof block !== "object") return;
  const b = block as Record<string, unknown>;
  const text = b.text;
  if (text && typeof text === "object") {
    const t = (text as { text?: string }).text;
    if (typeof t === "string" && t.trim()) parts.push(t);
  } else if (typeof text === "string" && text.trim()) {
    parts.push(text);
  }
  collectRichTextElements(b.elements, parts);
  const elements = b.elements;
  if (Array.isArray(elements)) {
    for (const el of elements) {
      if (el && typeof el === "object") {
        const elText = (el as { text?: string }).text;
        if (typeof elText === "string" && elText.trim()) parts.push(elText);
      }
    }
  }
}

/** Flatten blocks, attachments, and files so names in shared posts and uploads are searchable. */
export function enrichSlackMessageText(
  txt: string,
  dataJson: string | null | undefined,
): string {
  const parts = [txt.trim()];
  if (!dataJson?.trim()) return parts.filter(Boolean).join("\n");

  try {
    const data = JSON.parse(dataJson) as {
      text?: string;
      blocks?: unknown[];
      attachments?: Array<{
        text?: string;
        fallback?: string;
        title?: string;
        title_link?: string;
        from_url?: string;
        original_url?: string;
        blocks?: unknown[];
      }>;
      files?: Array<{ name?: string; title?: string; plain_text?: string }>;
    };

    if (typeof data.text === "string" && data.text.trim()) {
      parts.push(data.text.trim());
    }

    for (const block of data.blocks ?? []) {
      collectBlockText(block, parts);
    }
    for (const att of data.attachments ?? []) {
      if (att.text?.trim()) parts.push(att.text);
      if (att.fallback?.trim()) parts.push(att.fallback);
      if (att.title?.trim()) parts.push(att.title);
      for (const block of att.blocks ?? []) {
        collectBlockText(block, parts);
      }
      for (const url of [att.title_link, att.from_url, att.original_url]) {
        if (url?.trim()) parts.push(url);
      }
    }
    for (const file of data.files ?? []) {
      if (file.name?.trim()) parts.push(file.name);
      if (file.title?.trim() && file.title !== file.name) parts.push(file.title);
      if (file.plain_text?.trim()) parts.push(file.plain_text);
    }
  } catch {
    // ignore malformed JSON
  }

  return parts.filter(Boolean).join("\n");
}

/**
 * #writer-quality-alerts is almost entirely bot posts (Repeat-QA Monitor).
 * Standard weekly summary queries drop bot_message and require a human user id.
 */
export function queryWriterQualityAlertChannelMessages(
  db: SqliteQuery,
  channelId: string,
): WeeklySlackMessageRow[] {
  const raw = db.prepare(WRITER_QUALITY_CHANNEL_MESSAGES_SQL).all({
    channelId,
  }) as Array<{
    message_id: number;
    ts: string;
    text: string | null;
    thread_ts: string | null;
    parent_id: number | null;
    user_id: string | null;
    bot_id: string | null;
    username: string | null;
    subtype: string | null;
    data_json: string | null;
  }>;

  const out: WeeklySlackMessageRow[] = [];
  for (const r of raw) {
    if (!isIncludedMessage(r.subtype)) continue;

    const actor =
      r.user_id?.trim() ||
      r.bot_id?.trim() ||
      (r.username?.trim() ? `bot:${r.username.trim()}` : null);
    if (!actor) continue;

    const text = enrichSlackMessageText(r.text?.trim() ?? "", r.data_json);
    if (!text.trim()) continue;

    out.push({
      id: r.message_id,
      ts: parseSlackTs(r.ts),
      userId: actor.toUpperCase(),
      text,
      threadTs: r.thread_ts?.trim() || null,
      parentId: r.parent_id,
    });
  }
  return out;
}
