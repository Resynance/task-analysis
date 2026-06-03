#!/usr/bin/env npx tsx
/**
 * Export full slackdump archive for #openclaw-task-writing-sprint (text only).
 *
 * Prerequisite:
 *   slackdump archive -o projects/openclaw/openclaw-task-writing-sprint-slack/slackdump-archive \
 *     -files=false -y -load-env C0AP4QPB5BQ
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { loadSlackUserDisplayNames } from "@/lib/mentorship-slack-users";

const CHANNEL_ID = "C0AP4QPB5BQ";
const CHANNEL_NAME = "openclaw-task-writing-sprint";

const ROOT = process.cwd();
const OUT_BASE = path.join(
  ROOT,
  "projects/openclaw/openclaw-task-writing-sprint-slack",
);
const ARCHIVE_DIR = path.join(OUT_BASE, "slackdump-archive");
const SQLITE = path.join(ARCHIVE_DIR, "slackdump.sqlite");

const MESSAGES_SQL = `
WITH ranked AS (
  SELECT
    m.ID AS message_id,
    m.TS AS ts,
    m.TXT AS text,
    m.THREAD_TS AS thread_ts,
    m.PARENT_ID AS parent_id,
    m.IS_PARENT AS is_parent,
    json_extract(CAST(m.DATA AS TEXT), '$.user') AS user_id,
    json_extract(CAST(m.DATA AS TEXT), '$.subtype') AS subtype,
    ROW_NUMBER() OVER (PARTITION BY m.ID ORDER BY m.CHUNK_ID DESC) AS rn
  FROM MESSAGE m
  INNER JOIN CHUNK ch ON m.CHUNK_ID = ch.ID
  WHERE ch.TYPE_ID IN (0, 1)
    AND m.CHANNEL_ID = @channelId
)
SELECT *
FROM ranked
WHERE rn = 1
ORDER BY CAST(ts AS REAL) ASC
`;

const HUMAN_SUBTYPES = new Set([
  "",
  "thread_broadcast",
  "file_share",
  "file_comment",
]);

type ExportedMessage = {
  messageId: number;
  ts: string;
  tsUtc: string;
  userId: string;
  userLabel: string;
  text: string;
  subtype: string | null;
  threadTs: string | null;
  parentId: number | null;
  isParent: boolean;
};

function parseTs(ts: string): Date {
  return new Date(Number.parseFloat(ts) * 1000);
}

function isHumanMessage(subtype: string | null): boolean {
  return HUMAN_SUBTYPES.has((subtype ?? "").trim().toLowerCase());
}

function formatMd(messages: ExportedMessage[], range: { oldest: string; newest: string }): string {
  const lines: string[] = [
    `# #${CHANNEL_NAME} — full channel history`,
    "",
    `Exported ${new Date().toISOString()} from slackdump archive (text only, no attachments).`,
    `Span: ${range.oldest} → ${range.newest}`,
    "",
  ];
  for (const m of messages) {
    lines.push(`## ${m.userLabel} · ${m.tsUtc}`);
    if (m.threadTs && m.threadTs !== m.ts) {
      lines.push(`_thread root: ${m.threadTs}_`);
    }
    lines.push("");
    lines.push(m.text || "_(empty)_");
    lines.push("");
    lines.push("---");
    lines.push("");
  }
  return lines.join("\n");
}

function main(): void {
  if (!existsSync(SQLITE)) {
    throw new Error(
      `Missing archive: ${SQLITE}. Run slackdump archive for #${CHANNEL_NAME} first.`,
    );
  }

  const db = new Database(SQLITE, { readonly: true, fileMustExist: true });
  const userLabels = loadSlackUserDisplayNames(db);

  const msgRows = db.prepare(MESSAGES_SQL).all({ channelId: CHANNEL_ID }) as Array<{
    message_id: number;
    ts: string;
    text: string | null;
    thread_ts: string | null;
    parent_id: number | null;
    is_parent: number;
    user_id: string | null;
    subtype: string | null;
  }>;

  const messages: ExportedMessage[] = [];
  for (const r of msgRows) {
    if (!isHumanMessage(r.subtype)) continue;
    const userId = (r.user_id ?? "").trim().toUpperCase();
    if (!userId) continue;
    const text = r.text?.trim() ?? "";
    if (!text) continue;
    messages.push({
      messageId: r.message_id,
      ts: r.ts,
      tsUtc: parseTs(r.ts).toISOString(),
      userId,
      userLabel: userLabels.get(userId) ?? userId,
      text,
      subtype: r.subtype,
      threadTs: r.thread_ts?.trim() || null,
      parentId: r.parent_id,
      isParent: Boolean(r.is_parent),
    });
  }

  db.close();

  mkdirSync(OUT_BASE, { recursive: true });
  const range =
    messages.length > 0
      ? {
          oldest: messages[0]!.tsUtc,
          newest: messages[messages.length - 1]!.tsUtc,
        }
      : { oldest: "—", newest: "—" };

  const meta = {
    channelId: CHANNEL_ID,
    channelName: CHANNEL_NAME,
    scope: "full_channel_history",
    exportedAtUtc: new Date().toISOString(),
    archiveDir: path.relative(ROOT, ARCHIVE_DIR),
    attachmentsIncluded: false,
    messageCount: messages.length,
    oldestMessageUtc: range.oldest,
    newestMessageUtc: range.newest,
  };

  const jsonPath = path.join(OUT_BASE, "conversation.json");
  const mdPath = path.join(OUT_BASE, "conversation.md");
  writeFileSync(jsonPath, JSON.stringify({ meta, messages }, null, 2), "utf8");
  writeFileSync(mdPath, formatMd(messages, range), "utf8");

  console.log(`Wrote ${jsonPath} (${messages.length} messages)`);
  console.log(`Wrote ${mdPath}`);
  console.log(`Span: ${range.oldest} → ${range.newest}`);
}

main();
