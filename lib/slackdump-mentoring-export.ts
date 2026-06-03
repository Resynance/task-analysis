import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

export type MentoringChannelMemberRow = {
  channelId: string;
  channelName: string;
  userId: string;
  slackUsername: string;
  realName: string | null;
  email: string | null;
};

const MENTORING_MEMBERS_SQL = `
SELECT
  cu.CHANNEL_ID AS channel_id,
  c.NAME AS channel_name,
  cu.USER_ID AS user_id,
  u.USERNAME AS slack_username,
  json_extract(CAST(u.DATA AS TEXT), '$.profile.real_name') AS real_name,
  json_extract(CAST(u.DATA AS TEXT), '$.profile.email') AS email
FROM CHANNEL_USER cu
INNER JOIN (
  SELECT ID AS channel_id, MAX(CHUNK_ID) AS mx
  FROM CHANNEL
  GROUP BY ID
) lc ON cu.CHANNEL_ID = lc.channel_id
INNER JOIN CHANNEL c ON c.ID = lc.channel_id AND c.CHUNK_ID = lc.mx
INNER JOIN (
  SELECT CHANNEL_ID, USER_ID, MAX(CHUNK_ID) AS mx
  FROM CHANNEL_USER
  GROUP BY CHANNEL_ID, USER_ID
) lcu
  ON cu.CHANNEL_ID = lcu.CHANNEL_ID
  AND cu.USER_ID = lcu.USER_ID
  AND cu.CHUNK_ID = lcu.mx
INNER JOIN (
  SELECT ID AS user_id, MAX(CHUNK_ID) AS mx
  FROM S_USER
  GROUP BY ID
) lu ON cu.USER_ID = lu.user_id
INNER JOIN S_USER u ON u.ID = lu.user_id AND u.CHUNK_ID = lu.mx
WHERE LOWER(COALESCE(c.NAME, '')) LIKE @pattern ESCAPE '\\'
ORDER BY c.NAME COLLATE NOCASE, u.USERNAME COLLATE NOCASE
`;

export function channelNameMatchesPattern(
  name: string | null | undefined,
  pattern: string,
): boolean {
  const needle = pattern.trim().toLowerCase();
  if (!needle) return true;
  return (name ?? "").toLowerCase().includes(needle);
}

/** LIKE pattern for SQLite: %mentoring% with optional custom needle. */
export function sqliteLikePattern(needle: string): string {
  const escaped = needle
    .toLowerCase()
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
  return `%${escaped}%`;
}

export function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function mentoringMembersToCsv(rows: MentoringChannelMemberRow[]): string {
  const header = [
    "channel_id",
    "channel_name",
    "user_id",
    "slack_username",
    "real_name",
    "email",
  ];
  const lines = [
    header.join(","),
    ...rows.map((r) =>
      [
        r.channelId,
        r.channelName,
        r.userId,
        r.slackUsername,
        r.realName ?? "",
        r.email ?? "",
      ]
        .map((v) => escapeCsvField(String(v)))
        .join(","),
    ),
  ];
  return `${lines.join("\n")}\n`;
}

export type SqliteQuery = {
  prepare: (sql: string) => {
    all: (params?: Record<string, string>) => unknown[];
  };
};

export function queryMentoringChannelMembers(
  db: SqliteQuery,
  pattern = "mentoring",
): MentoringChannelMemberRow[] {
  const like = sqliteLikePattern(pattern);
  const raw = db.prepare(MENTORING_MEMBERS_SQL).all({ pattern: like }) as Array<{
    channel_id: string;
    channel_name: string | null;
    user_id: string;
    slack_username: string;
    real_name: string | null;
    email: string | null;
  }>;

  return raw.map((r) => ({
    channelId: r.channel_id,
    channelName: r.channel_name ?? r.channel_id,
    userId: r.user_id,
    slackUsername: r.slack_username,
    realName: r.real_name?.trim() || null,
    email: r.email?.trim() || null,
  }));
}

function readEnvSqlitePathFromFile(envFilePath: string): string | null {
  if (!existsSync(envFilePath)) return null;
  const text = readFileSync(envFilePath, "utf8");
  const m = text.match(/^\s*SLACKDUMP_SQLITE_PATH\s*=\s*(.+)\s*$/m);
  if (!m) return null;
  const raw = m[1].trim().replace(/^["']|["']$/g, "");
  return raw || null;
}

function newestSlackdumpSqliteInHome(homeDir: string): string | null {
  let best: { path: string; mtimeMs: number } | null = null;
  let entries: string[];
  try {
    entries = readdirSync(homeDir);
  } catch {
    return null;
  }
  for (const name of entries) {
    if (!name.startsWith("slackdump_")) continue;
    const candidate = path.join(homeDir, name, "slackdump.sqlite");
    if (!existsSync(candidate)) continue;
    const mtimeMs = statSync(candidate).mtimeMs;
    if (!best || mtimeMs > best.mtimeMs) {
      best = { path: candidate, mtimeMs };
    }
  }
  return best?.path ?? null;
}

/** Default archive written by `npm run mentorship:slack-members -- --fetch`. */
export function defaultMentorshipSlackdumpPath(projectRoot?: string): string {
  return path.join(
    projectRoot ?? process.cwd(),
    "mentorship",
    "slackdump-archive",
    "slackdump.sqlite",
  );
}

/**
 * Resolve slackdump.sqlite: explicit → env → project mentorship archive →
 * slackdump-explorer .env.local → newest ~/slackdump_*.
 */
export function resolveSlackdumpSqlitePath(options?: {
  explicit?: string;
  projectRoot?: string;
  homeDir?: string;
}): string {
  const projectRoot = options?.projectRoot ?? process.cwd();
  const homeDir = options?.homeDir ?? process.env.HOME ?? "";

  if (options?.explicit?.trim()) {
    const p = path.resolve(options.explicit.trim());
    if (!existsSync(p)) {
      throw new Error(`SQLite file not found: ${p}`);
    }
    return p;
  }

  const fromEnv = process.env.SLACKDUMP_SQLITE_PATH?.trim();
  if (fromEnv) {
    const p = path.resolve(fromEnv);
    if (!existsSync(p)) {
      throw new Error(`SLACKDUMP_SQLITE_PATH not found: ${p}`);
    }
    return p;
  }

  const projectArchive = defaultMentorshipSlackdumpPath(projectRoot);
  if (existsSync(projectArchive)) {
    return projectArchive;
  }

  const siblingEnv = path.join(
    projectRoot,
    "..",
    "slackdump-explorer",
    ".env.local",
  );
  const fromSibling = readEnvSqlitePathFromFile(siblingEnv);
  if (fromSibling) {
    const p = path.resolve(fromSibling);
    if (existsSync(p)) return p;
  }

  if (homeDir) {
    const newest = newestSlackdumpSqliteInHome(homeDir);
    if (newest) return newest;
  }

  throw new Error(
    "Could not find slackdump.sqlite. Pass --sqlite, set SLACKDUMP_SQLITE_PATH, or run slackdump archive first.",
  );
}

export type SlackChannelListEntry = {
  id: string;
  name: string;
};

export function filterChannelsByNamePattern(
  channels: SlackChannelListEntry[],
  pattern: string,
): SlackChannelListEntry[] {
  return channels.filter((c) => channelNameMatchesPattern(c.name, pattern));
}

const CHANNEL_MEMBER_COUNTS_SQL = `
SELECT
  c.ID AS channel_id,
  c.NAME AS channel_name,
  CAST(json_extract(CAST(c.DATA AS TEXT), '$.num_members') AS INTEGER) AS slack_num_members,
  (
    SELECT COUNT(DISTINCT cu.USER_ID)
    FROM CHANNEL_USER cu
    WHERE cu.CHANNEL_ID = c.ID
  ) AS archived_member_count
FROM CHANNEL c
INNER JOIN (
  SELECT ID AS channel_id, MAX(CHUNK_ID) AS mx
  FROM CHANNEL
  GROUP BY ID
) lc ON c.ID = lc.channel_id AND c.CHUNK_ID = lc.mx
WHERE LOWER(COALESCE(c.NAME, '')) LIKE @pattern ESCAPE '\\'
ORDER BY c.NAME COLLATE NOCASE
`;

export type ChannelMemberCountRow = {
  channelId: string;
  channelName: string;
  slackNumMembers: number | null;
  archivedMemberCount: number;
};

export function queryMentoringChannelMemberCounts(
  db: SqliteQuery,
  pattern = "mentoring",
): ChannelMemberCountRow[] {
  const like = sqliteLikePattern(pattern);
  const raw = db
    .prepare(CHANNEL_MEMBER_COUNTS_SQL)
    .all({ pattern: like }) as Array<{
    channel_id: string;
    channel_name: string | null;
    slack_num_members: number | null;
    archived_member_count: number;
  }>;

  return raw.map((r) => ({
    channelId: r.channel_id,
    channelName: r.channel_name ?? r.channel_id,
    slackNumMembers: r.slack_num_members,
    archivedMemberCount: r.archived_member_count,
  }));
}

/** True when Slack-reported member count exceeds what the archive stored. */
export function channelMembershipLooksStale(row: ChannelMemberCountRow): boolean {
  if (row.slackNumMembers == null || row.slackNumMembers <= 0) return false;
  return row.archivedMemberCount < row.slackNumMembers;
}
