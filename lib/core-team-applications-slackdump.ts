import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import {
  CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES,
  normalizeCoreTeamApplicationsSlackChannelNames,
} from "@/lib/core-team-applications-slack-channels";
import {
  coreTeamSlackArchiveTimeWindow,
  slackdumpResumeArgs,
  slackdumpTimeWindowArgs,
  type CoreTeamSlackArchiveTimeWindow,
} from "@/lib/core-team-slack-analysis-shared";
import {
  defaultWeeklySlackSummarySqlitePath,
  runSlackdumpAsync,
} from "@/lib/weekly-slack-summary-slackdump";
import { withSlackdumpApiConfig } from "@/lib/slackdump-api-config";
import type { SlackChannelListEntry } from "@/lib/slackdump-mentoring-export";

export function defaultCoreTeamApplicationsSlackArchiveDir(
  projectRoot?: string,
): string {
  return path.join(
    projectRoot ?? process.cwd(),
    "projects/core-team-applications/slackdump-archive",
  );
}

export function defaultCoreTeamApplicationsSlackSqlitePath(
  projectRoot?: string,
): string {
  return path.join(
    defaultCoreTeamApplicationsSlackArchiveDir(projectRoot),
    "slackdump.sqlite",
  );
}

/** Dedicated archive first, then weekly summary archive (includes the same channels). */
export function resolveCoreTeamApplicationsSlackSqlitePath(options?: {
  explicit?: string;
  projectRoot?: string;
}): string | null {
  const projectRoot = options?.projectRoot ?? process.cwd();
  if (options?.explicit?.trim()) {
    const resolved = path.resolve(options.explicit.trim());
    return existsSync(resolved) ? resolved : null;
  }
  const dedicated = defaultCoreTeamApplicationsSlackSqlitePath(projectRoot);
  if (existsSync(dedicated)) return dedicated;
  const weekly = defaultWeeklySlackSummarySqlitePath(projectRoot);
  if (existsSync(weekly)) return weekly;
  return null;
}

export type CoreTeamApplicationsSlackArchiveStatus = {
  exists: boolean;
  sqlitePath: string;
  dedicatedPath: string;
  updatedAtIso: string | null;
  usingWeeklyFallback: boolean;
};

export function loadCoreTeamApplicationsSlackArchiveStatus(
  projectRoot?: string,
): CoreTeamApplicationsSlackArchiveStatus {
  const dedicatedPath = defaultCoreTeamApplicationsSlackSqlitePath(projectRoot);
  const resolved = resolveCoreTeamApplicationsSlackSqlitePath({ projectRoot });
  if (!resolved) {
    return {
      exists: false,
      sqlitePath: dedicatedPath,
      dedicatedPath,
      updatedAtIso: null,
      usingWeeklyFallback: false,
    };
  }
  const mtimeMs = statSync(resolved).mtimeMs;
  return {
    exists: true,
    sqlitePath: resolved,
    dedicatedPath,
    updatedAtIso: Number.isFinite(mtimeMs)
      ? new Date(mtimeMs).toISOString()
      : null,
    usingWeeklyFallback:
      path.resolve(resolved) !== path.resolve(dedicatedPath) &&
      existsSync(resolved),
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

export function matchCoreTeamApplicationsSlackChannels(
  channels: SlackChannelListEntry[],
  channelNames?: readonly string[],
): SlackChannelListEntry[] {
  const names = normalizeCoreTeamApplicationsSlackChannelNames(channelNames);
  const byName = new Map(
    channels.map((c) => [c.name.trim().toLowerCase(), c] as const),
  );
  const matched: SlackChannelListEntry[] = [];
  const missing: string[] = [];
  for (const name of names) {
    const row = byName.get(name.toLowerCase());
    if (row) matched.push(row);
    else missing.push(name);
  }
  if (missing.length > 0) {
    throw new Error(
      `Slack channels not found (check workspace access): ${missing.join(", ")}`,
    );
  }
  return matched;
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

/**
 * slackdump archive flags for core-team channels.
 * Omit `-channel-users` by default (deleted users in history can abort the run).
 * Slack Connect members then lack S_USER rows until a hydrate/merge pass.
 * Set SLACKDUMP_CORE_TEAM_CHANNEL_USERS=1 or pass includeChannelUsers to opt in.
 */
export function coreTeamApplicationsSlackArchiveFlags(options?: {
  includeChannelUsers?: boolean;
}): string[] {
  const flags = ["-files=false", "-y", "-load-env"];
  const includeChannelUsers =
    options?.includeChannelUsers ??
    (process.env.SLACKDUMP_CORE_TEAM_CHANNEL_USERS === "1" ||
      process.env.SLACKDUMP_WEEKLY_CHANNEL_USERS === "1");
  if (includeChannelUsers) {
    flags.push("-channel-users");
  }
  return flags;
}

function isRecoverableUserArchiveError(message: string): boolean {
  return (
    /user_not_found/i.test(message) ||
    /error in subroutine user/i.test(message) ||
    /error listing users/i.test(message)
  );
}

const INTER_CHANNEL_PAUSE_MS = Number(
  process.env.SLACKDUMP_INTER_CHANNEL_PAUSE_MS ?? "3000",
);

async function pauseBetweenChannels(): Promise<void> {
  if (INTER_CHANNEL_PAUSE_MS <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, INTER_CHANNEL_PAUSE_MS));
}

async function archiveChannel(
  archiveDir: string,
  ch: SlackChannelListEntry,
  options?: {
    onProgress?: (label: string) => void;
    includeChannelUsers?: boolean;
    timeWindow?: CoreTeamSlackArchiveTimeWindow;
  },
): Promise<void> {
  const archiveArgs = [
    "archive",
    "-o",
    archiveDir,
    ...coreTeamApplicationsSlackArchiveFlags({
      includeChannelUsers: options?.includeChannelUsers,
    }),
    ...(options?.timeWindow ? slackdumpTimeWindowArgs(options.timeWindow) : []),
    ch.id,
  ];

  try {
    await runSlackdumpAsync(archiveArgs, {
      commandLabel: `slackdump archive (#${ch.name})`,
      onProgress: (hint) => options?.onProgress?.(`#${ch.name}: ${hint}`),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const sqlitePath = path.join(archiveDir, "slackdump.sqlite");
    if (!existsSync(sqlitePath) || !isRecoverableUserArchiveError(msg)) {
      throw err;
    }
    options?.onProgress?.(
      `#${ch.name}: deleted/missing Slack user — resuming archive…`,
    );
    await runSlackdumpAsync(slackdumpResumeArgs(archiveDir, ch.id), {
      commandLabel: `slackdump resume (#${ch.name})`,
      onProgress: (hint) => options?.onProgress?.(`#${ch.name}: ${hint}`),
    });
  }
}

async function resumeChannel(
  archiveDir: string,
  ch: SlackChannelListEntry,
  options?: {
    onProgress?: (label: string) => void;
  },
): Promise<void> {
  await runSlackdumpAsync(slackdumpResumeArgs(archiveDir, ch.id), {
    commandLabel: `slackdump resume (#${ch.name})`,
    onProgress: (hint) => options?.onProgress?.(`#${ch.name}: ${hint}`),
  });
}

/**
 * Create or update the shared sqlite archive for core-team Slack channels.
 * First run: full archive. Later runs: slackdump resume per channel (incremental).
 */
export async function fetchCoreTeamApplicationsSlackArchive(options?: {
  archiveDir?: string;
  projectRoot?: string;
  onProgress?: (label: string) => void;
  forceFullRefresh?: boolean;
  /** slackdump `-channel-users` (users.info per channel member, incl. Slack Connect). */
  includeChannelUsers?: boolean;
  /** Subset of {@link CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES}; defaults to all. */
  channelNames?: readonly string[];
  /** When set, slackdump fetches only this many days of history (page refreshes). */
  rollingWindowDays?: number;
}): Promise<{
  sqlitePath: string;
  incremental: boolean;
  channelCount: number;
  channelNames: string[];
  archiveTimeWindow: CoreTeamSlackArchiveTimeWindow | null;
}> {
  const archiveDir =
    options?.archiveDir ?? defaultCoreTeamApplicationsSlackArchiveDir(options?.projectRoot);
  mkdirSync(archiveDir, { recursive: true });

  const sqlitePath = path.join(archiveDir, "slackdump.sqlite");
  const selectedChannelNames = normalizeCoreTeamApplicationsSlackChannelNames(
    options?.channelNames,
  );
  const fetchingAllChannels =
    selectedChannelNames.length === CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES.length;
  const forceFullRefresh = options?.forceFullRefresh ?? false;
  const includeChannelUsers = options?.includeChannelUsers ?? false;
  const timeWindow =
    options?.rollingWindowDays != null && options.rollingWindowDays > 0
      ? coreTeamSlackArchiveTimeWindow(new Date(), options.rollingWindowDays)
      : null;

  if (timeWindow) {
    options?.onProgress?.(
      `Fetching last ${timeWindow.windowDays} days (${timeWindow.timeFrom} → ${timeWindow.timeTo} UTC)…`,
    );
  }

  if (forceFullRefresh && fetchingAllChannels) {
    clearPartialArchiveDb(archiveDir);
  } else if (forceFullRefresh) {
    options?.onProgress?.(
      `Re-fetching ${selectedChannelNames.length} selected channel(s)…`,
    );
  }

  const hadArchive =
    existsSync(sqlitePath) && !(forceFullRefresh && fetchingAllChannels);

  if (hadArchive && includeChannelUsers && fetchingAllChannels) {
    options?.onProgress?.(
      "Re-archiving with channel user profiles (-channel-users)…",
    );
    clearPartialArchiveDb(archiveDir);
  }

  const channels = matchCoreTeamApplicationsSlackChannels(
    listChannelsFromSlackdump(),
    selectedChannelNames,
  );
  const n = channels.length;
  const useResume =
    hadArchive && !forceFullRefresh && !includeChannelUsers;

  for (let i = 0; i < n; i += 1) {
    const ch = channels[i]!;
    const channelOpts = {
      onProgress: options?.onProgress,
      includeChannelUsers,
      timeWindow: timeWindow ?? undefined,
    };
    if (useResume) {
      options?.onProgress?.(`Resuming #${ch.name} (${i + 1}/${n})…`);
      try {
        await resumeChannel(archiveDir, ch, {
          onProgress: options?.onProgress,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!isRecoverableUserArchiveError(msg)) throw err;
        options?.onProgress?.(`#${ch.name}: resume failed — re-archiving…`);
        await archiveChannel(archiveDir, ch, channelOpts);
      }
    } else {
      options?.onProgress?.(`Archiving #${ch.name} (${i + 1}/${n})…`);
      await archiveChannel(archiveDir, ch, channelOpts);
    }
    if (i < n - 1) await pauseBetweenChannels();
  }

  if (!existsSync(sqlitePath)) {
    throw new Error(
      `slackdump finished but ${sqlitePath} was not created. Check slackdump auth and channel access.`,
    );
  }

  return {
    sqlitePath,
    incremental: hadArchive && !forceFullRefresh,
    channelCount: n,
    channelNames: selectedChannelNames,
    archiveTimeWindow: timeWindow,
  };
}
