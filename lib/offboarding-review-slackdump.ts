import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { withSlackdumpApiConfig } from "@/lib/slackdump-api-config";
import {
  OFFBOARDING_REVIEW_SLACK_CHANNEL_ID,
  OFFBOARDING_REVIEW_SLACK_CHANNEL_NAME,
} from "@/lib/offboarding-review-slack-channel";
import {
  resolveSlackdumpSqlitePath,
  type SlackChannelListEntry,
  type SqliteQuery,
} from "@/lib/slackdump-mentoring-export";
import {
  runSlackdumpAsync,
  weeklySlackSummaryArchiveFlags,
} from "@/lib/weekly-slack-summary-slackdump";

export function defaultOffboardingReviewSlackArchiveDir(projectRoot?: string): string {
  return path.join(
    projectRoot ?? process.cwd(),
    "projects/offboarding-review/slackdump-archive",
  );
}

export function defaultOffboardingReviewSlackSqlitePath(projectRoot?: string): string {
  return path.join(
    defaultOffboardingReviewSlackArchiveDir(projectRoot),
    "slackdump.sqlite",
  );
}

export function defaultOffboardingReviewSlackArchivePathForUi(projectRoot?: string): string {
  return defaultOffboardingReviewSlackSqlitePath(projectRoot);
}

export function resolveOffboardingReviewSlackSqlitePath(options?: {
  explicit?: string;
  projectRoot?: string;
}): string | null {
  const projectRoot = options?.projectRoot ?? process.cwd();
  if (options?.explicit?.trim()) {
    const p = path.resolve(options.explicit.trim());
    return existsSync(p) ? p : null;
  }
  const dedicated = defaultOffboardingReviewSlackSqlitePath(projectRoot);
  if (existsSync(dedicated)) return dedicated;
  try {
    return resolveSlackdumpSqlitePath({ projectRoot });
  } catch {
    return null;
  }
}

export type OffboardingReviewSlackArchiveStatus = {
  exists: boolean;
  sqlitePath: string;
  updatedAtIso: string | null;
};

export function loadOffboardingReviewSlackArchiveStatus(
  projectRoot?: string,
): OffboardingReviewSlackArchiveStatus {
  const sqlitePath = defaultOffboardingReviewSlackSqlitePath(projectRoot);
  if (!existsSync(sqlitePath)) {
    return { exists: false, sqlitePath, updatedAtIso: null };
  }
  const mtimeMs = statSync(sqlitePath).mtimeMs;
  return {
    exists: true,
    sqlitePath,
    updatedAtIso: Number.isFinite(mtimeMs)
      ? new Date(mtimeMs).toISOString()
      : null,
  };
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

export function resolveOffboardingReviewSlackChannelInDb(
  db: SqliteQuery,
): { channelId: string; channelName: string } | null {
  const row = db.prepare(CHANNEL_BY_NAME_SQL).all({
    name: OFFBOARDING_REVIEW_SLACK_CHANNEL_NAME,
    channelId: OFFBOARDING_REVIEW_SLACK_CHANNEL_ID,
  }) as Array<{ channel_id: string; channel_name: string | null }>;
  if (!row[0]?.channel_id) return null;
  return {
    channelId: row[0].channel_id,
    channelName:
      row[0].channel_name?.trim() || OFFBOARDING_REVIEW_SLACK_CHANNEL_NAME,
  };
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

export function resolveOffboardingReviewSlackChannelFromSlack(): SlackChannelListEntry {
  const needle = OFFBOARDING_REVIEW_SLACK_CHANNEL_NAME.toLowerCase();
  const ch = listChannelsFromSlackdump().find(
    (c) => c.name.trim().toLowerCase() === needle,
  );
  if (ch) return ch;
  return {
    id: OFFBOARDING_REVIEW_SLACK_CHANNEL_ID,
    name: OFFBOARDING_REVIEW_SLACK_CHANNEL_NAME,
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
  options?: { onProgress?: (label: string) => void },
): Promise<void> {
  const archiveArgs = [
    "archive",
    "-o",
    archiveDir,
    ...weeklySlackSummaryArchiveFlags(),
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
 * Fetch Slack history for #offboarding-task-designers.
 * First run: full archive. Later runs: slackdump resume (incremental).
 */
export async function fetchOffboardingReviewSlackArchive(options?: {
  archiveDir?: string;
  projectRoot?: string;
  onProgress?: (label: string) => void;
  /** Wipe local archive and re-fetch full history. */
  forceFullRefresh?: boolean;
}): Promise<{ sqlitePath: string; incremental: boolean }> {
  const archiveDir =
    options?.archiveDir ?? defaultOffboardingReviewSlackArchiveDir(options?.projectRoot);
  mkdirSync(archiveDir, { recursive: true });

  const sqlitePath = path.join(archiveDir, "slackdump.sqlite");
  const hadArchive = existsSync(sqlitePath) && !options?.forceFullRefresh;

  if (options?.forceFullRefresh) {
    clearPartialArchiveDb(archiveDir);
  }

  const ch = resolveOffboardingReviewSlackChannelFromSlack();

  if (hadArchive) {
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
      await archiveChannel(archiveDir, ch, options);
    }
  } else {
    options?.onProgress?.(`Archiving full history of #${ch.name}…`);
    await archiveChannel(archiveDir, ch, options);
  }

  if (!existsSync(sqlitePath)) {
    throw new Error(
      `slackdump finished but ${sqlitePath} was not created. Check slackdump auth.`,
    );
  }

  return { sqlitePath, incremental: hadArchive };
}

export function openOffboardingReviewSlackDb(sqlitePath: string): Database.Database {
  return new Database(sqlitePath, { readonly: true, fileMustExist: true });
}
