import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, unlinkSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { withSlackdumpApiConfig } from "@/lib/slackdump-api-config";
import { WRITER_QUALITY_ALERTS_CHANNEL_NAME } from "@/lib/writer-quality-analysis-channel";
import {
  resolveSlackdumpSqlitePath,
  type SlackChannelListEntry,
  type SqliteQuery,
} from "@/lib/slackdump-mentoring-export";
import {
  runSlackdumpAsync,
  weeklySlackSummaryArchiveFlags,
} from "@/lib/weekly-slack-summary-slackdump";

export function defaultWriterQualityAnalysisArchiveDir(projectRoot?: string): string {
  return path.join(
    projectRoot ?? process.cwd(),
    "writer-quality-analysis",
    "slackdump-archive",
  );
}

export function defaultWriterQualityAnalysisSqlitePath(projectRoot?: string): string {
  return path.join(
    defaultWriterQualityAnalysisArchiveDir(projectRoot),
    "slackdump.sqlite",
  );
}

export function resolveWriterQualityAnalysisSqlitePath(options?: {
  explicit?: string;
  projectRoot?: string;
}): string | null {
  const projectRoot = options?.projectRoot ?? process.cwd();
  if (options?.explicit?.trim()) {
    const p = path.resolve(options.explicit.trim());
    return existsSync(p) ? p : null;
  }
  const dedicated = defaultWriterQualityAnalysisSqlitePath(projectRoot);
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

const CHANNEL_BY_NAME_SQL = `
SELECT c.ID AS channel_id, c.NAME AS channel_name
FROM CHANNEL c
INNER JOIN (
  SELECT ID AS channel_id, MAX(CHUNK_ID) AS mx FROM CHANNEL GROUP BY ID
) lc ON c.ID = lc.channel_id AND c.CHUNK_ID = lc.mx
WHERE LOWER(TRIM(COALESCE(c.NAME, ''))) = LOWER(TRIM(@name))
LIMIT 1
`;

export function resolveWriterQualityAlertsChannelInDb(
  db: SqliteQuery,
): { channelId: string; channelName: string } | null {
  const row = db.prepare(CHANNEL_BY_NAME_SQL).all({
    name: WRITER_QUALITY_ALERTS_CHANNEL_NAME,
  }) as Array<{ channel_id: string; channel_name: string | null }>;
  if (!row[0]?.channel_id) return null;
  return {
    channelId: row[0].channel_id,
    channelName: row[0].channel_name?.trim() || WRITER_QUALITY_ALERTS_CHANNEL_NAME,
  };
}

function slackdumpBin(): string {
  return process.env.SLACKDUMP_BIN?.trim() || "slackdump";
}

function listChannelsFromSlackdump(): SlackChannelListEntry[] {
  const bin = slackdumpBin();
  const stdout = execFileSync(
    bin,
    withSlackdumpApiConfig(["list", "channels", "-format", "JSON", "-load-env"]),
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const parsed = JSON.parse(stdout) as Array<{ id?: string; name?: string }>;
  return parsed
    .filter((c) => typeof c.id === "string" && typeof c.name === "string")
    .map((c) => ({ id: c.id!, name: c.name! }));
}

export function resolveWriterQualityAlertsChannelFromSlack(): SlackChannelListEntry {
  const needle = WRITER_QUALITY_ALERTS_CHANNEL_NAME.toLowerCase();
  const ch = listChannelsFromSlackdump().find(
    (c) => c.name.trim().toLowerCase() === needle,
  );
  if (!ch) {
    throw new Error(
      `Slack channel #${WRITER_QUALITY_ALERTS_CHANNEL_NAME} not found. Confirm workspace access and channel name.`,
    );
  }
  return ch;
}

export async function fetchWriterQualityAlertsArchive(options?: {
  archiveDir?: string;
  projectRoot?: string;
  onProgress?: (label: string) => void;
}): Promise<string> {
  const archiveDir =
    options?.archiveDir ?? defaultWriterQualityAnalysisArchiveDir(options?.projectRoot);
  mkdirSync(archiveDir, { recursive: true });
  clearPartialArchiveDb(archiveDir);

  const ch = resolveWriterQualityAlertsChannelFromSlack();
  options?.onProgress?.(`Archiving #${ch.name}…`);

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
    if (!existsSync(sqlitePath)) throw err;
    options?.onProgress?.("Resuming archive after Slack user error…");
    await runSlackdumpAsync(["resume", archiveDir, ch.id], {
      commandLabel: `slackdump resume (#${ch.name})`,
      onProgress: (hint) => options?.onProgress?.(hint),
    });
  }

  const sqlitePath = path.join(archiveDir, "slackdump.sqlite");
  if (!existsSync(sqlitePath)) {
    throw new Error(
      `slackdump finished but ${sqlitePath} was not created. Check slackdump auth.`,
    );
  }
  return sqlitePath;
}

export function openWriterQualityAnalysisDb(sqlitePath: string): Database.Database {
  return new Database(sqlitePath, { readonly: true, fileMustExist: true });
}
