import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, unlinkSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import {
  OPENCLAW_ISSUE_TRACKER_CHANNEL_ID,
  OPENCLAW_ISSUE_TRACKER_CHANNEL_NAME,
} from "@/lib/openclaw-issue-tracker-channel";
import { withSlackdumpApiConfig } from "@/lib/slackdump-api-config";
import {
  resolveSlackdumpSqlitePath,
  type SlackChannelListEntry,
  type SqliteQuery,
} from "@/lib/slackdump-mentoring-export";
import { runSlackdumpAsync } from "@/lib/weekly-slack-summary-slackdump";

function openclawIssueTrackerArchiveFlags(options?: {
  includeChannelUsers?: boolean;
}): string[] {
  const flags = ["-files=false", "-y", "-load-env"];
  const includeChannelUsers =
    options?.includeChannelUsers ??
    (process.env.SLACKDUMP_OPENCLAW_CHANNEL_USERS === "1" ||
      process.env.SLACKDUMP_WEEKLY_CHANNEL_USERS === "1");
  if (includeChannelUsers) {
    flags.push("-channel-users");
  }
  return flags;
}

export function defaultOpenclawIssueTrackerArchiveDir(projectRoot?: string): string {
  return path.join(
    projectRoot ?? process.cwd(),
    "projects/openclaw/openclaw-task-writing-sprint-slack",
    "slackdump-archive",
  );
}

export function defaultOpenclawIssueTrackerSqlitePath(projectRoot?: string): string {
  return path.join(
    defaultOpenclawIssueTrackerArchiveDir(projectRoot),
    "slackdump.sqlite",
  );
}

export function resolveOpenclawIssueTrackerSqlitePath(options?: {
  explicit?: string;
  projectRoot?: string;
}): string | null {
  const projectRoot = options?.projectRoot ?? process.cwd();
  if (options?.explicit?.trim()) {
    const p = path.resolve(options.explicit.trim());
    return existsSync(p) ? p : null;
  }
  const dedicated = defaultOpenclawIssueTrackerSqlitePath(projectRoot);
  if (existsSync(dedicated)) return dedicated;
  try {
    return resolveSlackdumpSqlitePath({ projectRoot });
  } catch {
    return null;
  }
}

function clearPartialArchiveDb(archiveDir: string): void {
  for (const name of [
    "slackdump.sqlite",
    "slackdump.sqlite-wal",
    "slackdump.sqlite-shm",
  ]) {
    const p = path.join(archiveDir, name);
    if (existsSync(p)) {
      try {
        unlinkSync(p);
      } catch {
        // Best-effort
      }
    }
  }
}

function slackdumpBin(): string {
  return process.env.SLACKDUMP_BIN?.trim() || "slackdump";
}

function listChannelsFromSlackdump(): SlackChannelListEntry[] {
  const stdout = execFileSync(
    slackdumpBin(),
    withSlackdumpApiConfig(["list", "channels", "-format", "JSON", "-load-env"]),
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const parsed = JSON.parse(stdout) as Array<{ id?: string; name?: string }>;
  return parsed
    .filter((c) => typeof c.id === "string" && typeof c.name === "string")
    .map((c) => ({ id: c.id!, name: c.name! }));
}

export function resolveOpenclawIssueTrackerChannelFromSlack(): SlackChannelListEntry {
  const needle = OPENCLAW_ISSUE_TRACKER_CHANNEL_NAME.toLowerCase();
  const ch = listChannelsFromSlackdump().find(
    (c) => c.name.trim().toLowerCase() === needle,
  );
  if (!ch) {
    throw new Error(
      `Slack channel #${OPENCLAW_ISSUE_TRACKER_CHANNEL_NAME} not found. Confirm workspace access and channel name.`,
    );
  }
  return ch;
}

const CHANNEL_BY_NAME_SQL = `
SELECT c.ID AS channel_id, c.NAME AS channel_name
FROM CHANNEL c
INNER JOIN (
  SELECT ID AS channel_id, MAX(CHUNK_ID) AS mx FROM CHANNEL GROUP BY ID
) lc ON c.ID = lc.channel_id AND c.CHUNK_ID = lc.mx
WHERE LOWER(TRIM(COALESCE(c.NAME, ''))) = LOWER(TRIM(@name))
   OR c.ID = @channelId
LIMIT 1
`;

export function resolveOpenclawIssueTrackerChannelInDb(
  db: SqliteQuery,
): { channelId: string; channelName: string } | null {
  const row = db.prepare(CHANNEL_BY_NAME_SQL).all({
    name: OPENCLAW_ISSUE_TRACKER_CHANNEL_NAME,
    channelId: OPENCLAW_ISSUE_TRACKER_CHANNEL_ID,
  }) as Array<{ channel_id: string; channel_name: string | null }>;
  if (!row[0]?.channel_id) return null;
  return {
    channelId: row[0].channel_id,
    channelName:
      row[0].channel_name?.trim() || OPENCLAW_ISSUE_TRACKER_CHANNEL_NAME,
  };
}

function isRecoverableUserArchiveError(message: string): boolean {
  return (
    /user_not_found/i.test(message) ||
    /error in subroutine user/i.test(message) ||
    /error listing users/i.test(message)
  );
}

async function archiveChannel(
  archiveDir: string,
  ch: SlackChannelListEntry,
  options?: { onProgress?: (label: string) => void; includeChannelUsers?: boolean },
): Promise<void> {
  const archiveArgs = [
    "archive",
    "-o",
    archiveDir,
    ...openclawIssueTrackerArchiveFlags({
      includeChannelUsers: options?.includeChannelUsers,
    }),
    ch.id,
  ];

  try {
    await runSlackdumpAsync(archiveArgs, {
      commandLabel: `slackdump archive (#${ch.name})`,
      onProgress: (hint) => options?.onProgress?.(hint),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const sqlitePath = path.join(archiveDir, "slackdump.sqlite");
    if (!existsSync(sqlitePath) || !isRecoverableUserArchiveError(msg)) {
      throw err;
    }
    options?.onProgress?.("Resuming archive after Slack user error…");
    await runSlackdumpAsync(["resume", archiveDir, ch.id], {
      commandLabel: `slackdump resume (#${ch.name})`,
      onProgress: (hint) => options?.onProgress?.(hint),
    });
  }
}

/**
 * Fetch Slack history for the issue tracker channel.
 * First run (no archive): full archive. Later runs: slackdump resume (incremental).
 */
export async function fetchOpenclawIssueTrackerArchive(options?: {
  archiveDir?: string;
  projectRoot?: string;
  onProgress?: (label: string) => void;
  /** Wipe local archive and re-fetch full history. */
  forceFullRefresh?: boolean;
  /** slackdump `-channel-users` (Slack user.info per channel member). */
  includeChannelUsers?: boolean;
}): Promise<{ sqlitePath: string; incremental: boolean }> {
  const archiveDir =
    options?.archiveDir ?? defaultOpenclawIssueTrackerArchiveDir(options?.projectRoot);
  mkdirSync(archiveDir, { recursive: true });

  const sqlitePath = path.join(archiveDir, "slackdump.sqlite");
  const hadArchive = existsSync(sqlitePath) && !options?.forceFullRefresh;

  if (options?.forceFullRefresh) {
    clearPartialArchiveDb(archiveDir);
  }

  const ch = resolveOpenclawIssueTrackerChannelFromSlack();
  const fetchOpts = {
    onProgress: options?.onProgress,
    includeChannelUsers: options?.includeChannelUsers,
  };

  if (hadArchive && !options?.includeChannelUsers) {
    options?.onProgress?.(`Resuming archive for #${ch.name}…`);
    try {
      await runSlackdumpAsync(["resume", archiveDir, ch.id], {
        commandLabel: `slackdump resume (#${ch.name})`,
        onProgress: (hint) => options?.onProgress?.(hint),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!isRecoverableUserArchiveError(msg)) throw err;
      options?.onProgress?.("Resume failed — re-archiving channel…");
      await archiveChannel(archiveDir, ch, fetchOpts);
    }
  } else if (hadArchive && options?.includeChannelUsers) {
    options?.onProgress?.(
      "Re-archiving with channel user profiles (-channel-users)…",
    );
    clearPartialArchiveDb(archiveDir);
    await archiveChannel(archiveDir, ch, fetchOpts);
  } else {
    options?.onProgress?.(`Archiving full history of #${ch.name}…`);
    await archiveChannel(archiveDir, ch, fetchOpts);
  }

  if (!existsSync(sqlitePath)) {
    throw new Error(
      `slackdump finished but ${sqlitePath} was not created. Check slackdump auth.`,
    );
  }

  return { sqlitePath, incremental: hadArchive };
}

export function openOpenclawIssueTrackerDb(sqlitePath: string): Database.Database {
  return new Database(sqlitePath, { readonly: true, fileMustExist: true });
}
