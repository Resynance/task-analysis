#!/usr/bin/env npx tsx
/**
 * Export last-24h slackdump archive for #openclaw-task-writing-sprint to JSON + Markdown.
 *
 * Prerequisite: slackdump archive in projects/openclaw/openclaw-task-writing-sprint-slack/slackdump-archive/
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
    m.NUM_FILES AS num_files,
    CAST(m.DATA AS TEXT) AS data_json,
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

const FILES_SQL = `
SELECT
  f.ID AS file_id,
  f.MESSAGE_ID AS message_id,
  f.FILENAME AS filename,
  f.URL AS url,
  f.SIZE AS size,
  CAST(f.DATA AS TEXT) AS data_json
FROM FILE f
WHERE f.CHANNEL_ID = @channelId
ORDER BY f.MESSAGE_ID, f.IDX
`;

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
  attachments: Array<{
    fileId: string;
    filename: string | null;
    size: number;
    url: string | null;
    localPath: string | null;
  }>;
};

function parseTs(ts: string): Date {
  const sec = Number.parseFloat(ts);
  return new Date(sec * 1000);
}

function localUploadPath(fileId: string, filename: string | null): string | null {
  if (!filename?.trim()) return null;
  const rel = path.join("__uploads", fileId, filename);
  const abs = path.join(ARCHIVE_DIR, rel);
  return existsSync(abs) ? rel : null;
}

function formatMd(messages: ExportedMessage[]): string {
  const lines: string[] = [
    `# #${CHANNEL_NAME} — last 24 hours`,
    "",
    `Exported ${new Date().toISOString()} from slackdump archive.`,
    "",
  ];
  for (const m of messages) {
    lines.push(`## ${m.userLabel} · ${m.tsUtc}`);
    if (m.threadTs && m.threadTs !== m.ts) {
      lines.push(`_thread root: ${m.threadTs}_`);
    }
    lines.push("");
    lines.push(m.text || "_(empty)_");
    if (m.attachments.length > 0) {
      lines.push("");
      lines.push("**Attachments:**");
      for (const a of m.attachments) {
        const loc = a.localPath ? `\`${a.localPath}\`` : "(not downloaded)";
        lines.push(`- ${a.filename ?? a.fileId} (${a.size} bytes) — ${loc}`);
      }
    }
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

  const fileRows = db.prepare(FILES_SQL).all({ channelId: CHANNEL_ID }) as Array<{
    file_id: string;
    message_id: number | null;
    filename: string | null;
    url: string | null;
    size: number;
  }>;

  const filesByMessage = new Map<number, ExportedMessage["attachments"]>();
  for (const f of fileRows) {
    if (f.message_id == null) continue;
    const list = filesByMessage.get(f.message_id) ?? [];
    list.push({
      fileId: f.file_id,
      filename: f.filename,
      size: f.size ?? 0,
      url: f.url,
      localPath: localUploadPath(f.file_id, f.filename),
    });
    filesByMessage.set(f.message_id, list);
  }

  const msgRows = db.prepare(MESSAGES_SQL).all({ channelId: CHANNEL_ID }) as Array<{
    message_id: number;
    ts: string;
    text: string | null;
    thread_ts: string | null;
    parent_id: number | null;
    is_parent: number;
    num_files: number;
    user_id: string | null;
    subtype: string | null;
  }>;

  const messages: ExportedMessage[] = msgRows.map((r) => {
    const userId = (r.user_id ?? "unknown").trim().toUpperCase();
    const dt = parseTs(r.ts);
    return {
      messageId: r.message_id,
      ts: r.ts,
      tsUtc: dt.toISOString(),
      userId,
      userLabel: userLabels.get(userId) ?? userId,
      text: r.text?.trim() ?? "",
      subtype: r.subtype,
      threadTs: r.thread_ts?.trim() || null,
      parentId: r.parent_id,
      isParent: Boolean(r.is_parent),
      attachments: filesByMessage.get(r.message_id) ?? [],
    };
  });

  db.close();

  mkdirSync(OUT_BASE, { recursive: true });
  const meta = {
    channelId: CHANNEL_ID,
    channelName: CHANNEL_NAME,
    exportedAtUtc: new Date().toISOString(),
    archiveDir: path.relative(ROOT, ARCHIVE_DIR),
    messageCount: messages.length,
    attachmentFileCount: fileRows.length,
    downloadedAttachmentCount: fileRows.filter((f) =>
      localUploadPath(f.file_id, f.filename),
    ).length,
  };

  const jsonPath = path.join(OUT_BASE, "conversation-24h.json");
  const mdPath = path.join(OUT_BASE, "conversation-24h.md");
  writeFileSync(
    jsonPath,
    JSON.stringify({ meta, messages }, null, 2),
    "utf8",
  );
  writeFileSync(mdPath, formatMd(messages), "utf8");

  console.log(`Wrote ${jsonPath} (${messages.length} messages)`);
  console.log(`Wrote ${mdPath}`);
  console.log(
    `Attachments on disk: ${meta.downloadedAttachmentCount}/${meta.attachmentFileCount} in ${path.relative(ROOT, path.join(ARCHIVE_DIR, "__uploads"))}/`,
  );
}

main();
