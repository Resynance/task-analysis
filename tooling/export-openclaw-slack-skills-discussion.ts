#!/usr/bin/env npx tsx
/**
 * Export #openclaw-task-writing-sprint messages about "skills" from the full channel archive
 * (text only, no attachments). Uses projects/openclaw/openclaw-task-writing-sprint-slack/slackdump-archive/.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { loadSlackUserDisplayNames } from "@/lib/mentorship-slack-users";

const CHANNEL_ID = "C0AP4QPB5BQ";
const CHANNEL_NAME = "openclaw-task-writing-sprint";
const SKILL_RE = /\bskills?\b/i;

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

type Row = {
  message_id: number;
  ts: string;
  text: string | null;
  thread_ts: string | null;
  parent_id: number | null;
  is_parent: number;
  user_id: string | null;
  subtype: string | null;
};

type ExportedMessage = {
  messageId: number;
  ts: string;
  tsUtc: string;
  userId: string;
  userLabel: string;
  text: string;
  threadTs: string | null;
  parentId: number | null;
  isParent: boolean;
  mentionsSkill: boolean;
  includedBecause: "direct_match" | "thread_context";
};

function parseTs(ts: string): Date {
  return new Date(Number.parseFloat(ts) * 1000);
}

function threadRootTs(row: Row): string {
  return (row.thread_ts?.trim() || row.ts).trim();
}

function isHumanMessage(subtype: string | null): boolean {
  const s = (subtype ?? "").trim().toLowerCase();
  return ["", "thread_broadcast", "file_share", "file_comment"].includes(s);
}

function rowToMessage(
  r: Row,
  userLabels: Map<string, string>,
  includedBecause: ExportedMessage["includedBecause"],
  mentionsSkill: boolean,
): ExportedMessage | null {
  if (!isHumanMessage(r.subtype)) return null;
  const userId = (r.user_id ?? "").trim().toUpperCase();
  if (!userId) return null;
  const text = r.text?.trim() ?? "";
  if (!text) return null;
  return {
    messageId: r.message_id,
    ts: r.ts,
    tsUtc: parseTs(r.ts).toISOString(),
    userId,
    userLabel: userLabels.get(userId) ?? userId,
    text,
    threadTs: r.thread_ts?.trim() || null,
    parentId: r.parent_id,
    isParent: Boolean(r.is_parent),
    mentionsSkill,
    includedBecause,
  };
}

function formatMd(threads: Array<{ threadTs: string; messages: ExportedMessage[] }>): string {
  const lines: string[] = [
    `# #${CHANNEL_NAME} — discussion about skills`,
    "",
    "Full channel history, text only (no attachments). Includes full threads where any message mentions “skill” / “skills”.",
    "",
  ];
  for (const { threadTs, messages } of threads) {
    const first = messages[0];
    lines.push(`## Thread ${threadTs}`);
    lines.push(`_${messages.length} message(s)_`);
    lines.push("");
    for (const m of messages) {
      const tag = m.mentionsSkill ? "" : " _(context)_";
      lines.push(`### ${m.userLabel} · ${m.tsUtc}${tag}`);
      lines.push("");
      lines.push(m.text);
      lines.push("");
    }
    lines.push("---");
    lines.push("");
  }
  return lines.join("\n");
}

function main(): void {
  if (!existsSync(SQLITE)) {
    throw new Error(`Missing archive: ${SQLITE}`);
  }

  const db = new Database(SQLITE, { readonly: true, fileMustExist: true });
  const userLabels = loadSlackUserDisplayNames(db);
  const rows = db.prepare(MESSAGES_SQL).all({ channelId: CHANNEL_ID }) as Row[];
  db.close();

  const skillThreadRoots = new Set<string>();
  const directMatchIds = new Set<number>();

  for (const r of rows) {
    const text = r.text?.trim() ?? "";
    if (!text || !SKILL_RE.test(text)) continue;
    skillThreadRoots.add(threadRootTs(r));
    directMatchIds.add(r.message_id);
  }

  const included: ExportedMessage[] = [];
  for (const r of rows) {
    const root = threadRootTs(r);
    const inSkillThread = skillThreadRoots.has(root);
    const direct = directMatchIds.has(r.message_id);
    if (!inSkillThread && !direct) continue;

    const mentionsSkill = SKILL_RE.test(r.text?.trim() ?? "");
    const msg = rowToMessage(
      r,
      userLabels,
      direct || mentionsSkill ? "direct_match" : "thread_context",
      mentionsSkill,
    );
    if (msg) included.push(msg);
  }

  const byThread = new Map<string, ExportedMessage[]>();
  for (const m of included) {
    const root = m.threadTs?.trim() || m.ts;
    const list = byThread.get(root) ?? [];
    list.push(m);
    byThread.set(root, list);
  }

  const threads = [...byThread.entries()]
    .sort((a, b) => Number.parseFloat(a[0]) - Number.parseFloat(b[0]))
    .map(([threadTs, messages]) => ({
      threadTs,
      messages: messages.sort(
        (x, y) => Number.parseFloat(x.ts) - Number.parseFloat(y.ts),
      ),
    }));

  const standalone = included
    .filter((m) => !m.threadTs || m.threadTs === m.ts)
    .filter((m) => m.mentionsSkill && !byThread.has(m.ts));

  mkdirSync(OUT_BASE, { recursive: true });

  const meta = {
    channelId: CHANNEL_ID,
    channelName: CHANNEL_NAME,
    exportedAtUtc: new Date().toISOString(),
    scope: "full_channel_history",
    filter: "messages matching /\\bskills?\\b/i plus full thread context",
    attachmentsIncluded: false,
    skillThreadCount: threads.length,
    messageCount: included.length,
    directSkillMentionCount: included.filter((m) => m.mentionsSkill).length,
  };

  const payload = { meta, threads, standaloneChannelPosts: standalone };
  const jsonPath = path.join(OUT_BASE, "skills-discussion.json");
  const mdPath = path.join(OUT_BASE, "skills-discussion.md");

  writeFileSync(jsonPath, JSON.stringify(payload, null, 2), "utf8");
  writeFileSync(mdPath, formatMd(threads), "utf8");

  console.log(`Wrote ${jsonPath}`);
  console.log(
    `  ${meta.messageCount} messages in ${meta.skillThreadCount} thread(s); ${meta.directSkillMentionCount} direct skill mention(s)`,
  );
  console.log(`Wrote ${mdPath}`);
}

main();
