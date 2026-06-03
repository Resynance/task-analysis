import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, unlinkSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { resolveSlackChannelForPod } from "@/lib/mentorship-slack-channel";
import {
  resolveSlackdumpSqlitePath,
  type SlackChannelListEntry,
  type SqliteQuery,
} from "@/lib/slackdump-mentoring-export";
import { withSlackdumpApiConfig } from "@/lib/slackdump-api-config";
import { WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES } from "@/lib/weekly-slack-summary-channels";

const STDERR_TAIL_MAX = 12_000;

export function defaultWeeklySlackSummaryArchiveDir(projectRoot?: string): string {
  return path.join(
    projectRoot ?? process.cwd(),
    "weekly-slack-summary",
    "slackdump-archive",
  );
}

export function defaultWeeklySlackSummarySqlitePath(projectRoot?: string): string {
  return path.join(
    defaultWeeklySlackSummaryArchiveDir(projectRoot),
    "slackdump.sqlite",
  );
}

/**
 * Prefer `weekly-slack-summary/slackdump-archive/slackdump.sqlite`, then the
 * standard mentorship / env / home resolution chain.
 */
export function resolveWeeklySlackSummarySqlitePath(options?: {
  explicit?: string;
  projectRoot?: string;
  homeDir?: string;
}): string {
  const projectRoot = options?.projectRoot ?? process.cwd();
  if (options?.explicit?.trim()) {
    return resolveSlackdumpSqlitePath({
      explicit: options.explicit,
      projectRoot,
      homeDir: options?.homeDir,
    });
  }
  const dedicated = defaultWeeklySlackSummarySqlitePath(projectRoot);
  if (existsSync(dedicated)) return dedicated;
  return resolveSlackdumpSqlitePath({ projectRoot, homeDir: options?.homeDir });
}

function slackdumpBin(): string {
  return process.env.SLACKDUMP_BIN?.trim() || "slackdump";
}

function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-9;]*m/g, "");
}

function appendTail(buffer: string, chunk: string, maxLen: number): string {
  const next = buffer + chunk;
  return next.length <= maxLen ? next : next.slice(-maxLen);
}

/** Best-effort progress line from slackdump stderr (INFO logs). */
export function parseSlackdumpArchiveProgressLine(line: string): string | null {
  const clean = stripAnsi(line).trim();
  if (!clean) return null;
  if (/rate limit/i.test(clean)) return "Slack rate limit — waiting…";
  const channel = clean.match(/result:\s*<(C[A-Z0-9]+)>/i);
  if (channel) return `Fetching ${channel[1]}…`;
  const thread = clean.match(/Thread\[(C[A-Z0-9]+):/i);
  if (thread) return `Fetching threads in ${thread[1]}…`;
  return null;
}

function formatSlackdumpFailure(
  commandLabel: string,
  code: number | null,
  signal: NodeJS.Signals | null,
  stderrTail: string,
  timedOut: boolean,
  timeoutMs: number,
): string {
  let msg = timedOut
    ? `${commandLabel} timed out after ${Math.round(timeoutMs / 60_000)} minutes`
    : `${commandLabel} failed (exit ${code ?? "unknown"}${signal ? `, ${signal}` : ""})`;
  const tail = stripAnsi(stderrTail).trim();
  const tailLines = tail.split("\n").filter(Boolean).slice(-10).join("\n");
  if (tailLines) msg += `.\n\nLast log lines:\n${tailLines}`;
  msg +=
    "\n\nTip: run `npm run weekly-slack-summary:fetch` in a terminal (often 10–20 minutes with rate limits), then run the summary without “Refresh from Slack first”.";
  if (isRecoverableUserArchiveError(stderrTail)) {
    msg +=
      "\n\nThis often means a deleted user is still referenced in channel history. Weekly fetch avoids `-channel-users` for that reason; retry, or set SLACKDUMP_WEEKLY_CHANNEL_USERS=1 only if you need per-channel member lists.";
  }
  return msg;
}

/**
 * Run slackdump without blocking the event loop; stderr is tailed (not fully buffered).
 */
export async function runSlackdumpAsync(
  args: string[],
  options?: {
    onProgress?: (label: string) => void;
    /** 0 = no timeout. Default from SLACKDUMP_ARCHIVE_TIMEOUT_MS or 0. */
    timeoutMs?: number;
    commandLabel?: string;
  },
): Promise<void> {
  const bin = slackdumpBin();
  const fullArgs = withSlackdumpApiConfig(args);
  const timeoutMs =
    options?.timeoutMs ??
    (Number(process.env.SLACKDUMP_ARCHIVE_TIMEOUT_MS) || 0);
  const commandLabel =
    options?.commandLabel ?? `slackdump ${args[0] ?? "command"}`;

  await new Promise<void>((resolve, reject) => {
    const child = spawn(bin, fullArgs, {
      stdio: ["ignore", "ignore", "pipe"],
      env: process.env,
    });

    let stderrTail = "";
    let timedOut = false;

    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => {
      stderrTail = appendTail(stderrTail, chunk, STDERR_TAIL_MAX);
      for (const line of chunk.split("\n")) {
        const hint = parseSlackdumpArchiveProgressLine(line);
        if (hint) options?.onProgress?.(hint);
      }
    });

    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            child.kill("SIGTERM");
          }, timeoutMs)
        : null;

    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });

    child.on("close", (code, signal) => {
      if (timer) clearTimeout(timer);
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new Error(
          formatSlackdumpFailure(
            commandLabel,
            code,
            signal,
            stderrTail,
            timedOut,
            timeoutMs,
          ),
        ),
      );
    });
  });
}

function runSlackdumpSync(args: string[]): string {
  return execFileSync(slackdumpBin(), withSlackdumpApiConfig(args), {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function listChannelsFromSlackdump(): SlackChannelListEntry[] {
  const stdout = runSlackdumpSync([
    "list",
    "channels",
    "-format",
    "JSON",
    "-load-env",
  ]);
  const parsed = JSON.parse(stdout) as Array<{ id?: string; name?: string }>;
  return parsed
    .filter((c) => typeof c.id === "string" && typeof c.name === "string")
    .map((c) => ({ id: c.id!, name: c.name! }));
}

export function matchWeeklySlackSummaryChannels(
  channels: SlackChannelListEntry[],
): SlackChannelListEntry[] {
  const byName = new Map(
    channels.map((c) => [c.name.trim().toLowerCase(), c] as const),
  );
  const matched: SlackChannelListEntry[] = [];
  const missing: string[] = [];
  for (const name of WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES) {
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

/**
 * slackdump archive flags: message text only (no uploads or avatars).
 * We omit `-channel-users` so slackdump does not call users.info per author;
 * deleted users (still referenced in old messages) otherwise abort with user_not_found.
 * Set SLACKDUMP_WEEKLY_CHANNEL_USERS=1 to opt back in (stricter roster, higher fail risk).
 */
export function weeklySlackSummaryArchiveFlags(): string[] {
  const flags = ["-files=false", "-y", "-load-env"];
  if (process.env.SLACKDUMP_WEEKLY_CHANNEL_USERS === "1") {
    flags.push("-channel-users");
  }
  return flags;
}

const INTER_CHANNEL_PAUSE_MS = Number(
  process.env.SLACKDUMP_INTER_CHANNEL_PAUSE_MS ?? "3000",
);

function pauseBetweenChannels(): Promise<void> {
  if (INTER_CHANNEL_PAUSE_MS <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, INTER_CHANNEL_PAUSE_MS));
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
        // Best-effort; resume may still work if delete fails (file locked).
      }
    }
  }
}

function isRecoverableUserArchiveError(message: string): boolean {
  return (
    /user_not_found/i.test(message) ||
    /error in subroutine user/i.test(message) ||
    /error listing users/i.test(message)
  );
}

async function archiveWeeklyChannel(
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
    await runSlackdumpAsync(["resume", archiveDir, ch.id], {
      commandLabel: `slackdump resume (#${ch.name})`,
      onProgress: (hint) => options?.onProgress?.(`#${ch.name}: ${hint}`),
    });
  }
}

/**
 * Archive a single weekly-summary channel into the shared sqlite DB.
 * Use `clearArchiveFirst` on the first channel of a full refresh.
 */
export async function archiveOneWeeklySlackSummaryChannel(
  channel: SlackChannelListEntry,
  options?: {
    archiveDir?: string;
    projectRoot?: string;
    onProgress?: (label: string) => void;
    clearArchiveFirst?: boolean;
    pauseAfter?: boolean;
  },
): Promise<string> {
  const archiveDir =
    options?.archiveDir ?? defaultWeeklySlackSummaryArchiveDir(options?.projectRoot);
  mkdirSync(archiveDir, { recursive: true });
  if (options?.clearArchiveFirst) clearPartialArchiveDb(archiveDir);

  await archiveWeeklyChannel(archiveDir, channel, {
    onProgress: options?.onProgress,
  });
  if (options?.pauseAfter) await pauseBetweenChannels();

  const sqlitePath = path.join(archiveDir, "slackdump.sqlite");
  if (!existsSync(sqlitePath)) {
    throw new Error(
      `slackdump finished but ${sqlitePath} was not created. Check slackdump auth and channel access.`,
    );
  }
  return sqlitePath;
}

export function listOrderedWeeklySlackSummaryChannelsFromSlack(): SlackChannelListEntry[] {
  return matchWeeklySlackSummaryChannels(listChannelsFromSlackdump());
}

/**
 * Archive weekly-summary channels into one sqlite DB (one channel per slackdump run
 * to reduce rate-limit failures). Non-blocking for long runs.
 */
export async function fetchWeeklySlackSummaryArchive(options?: {
  archiveDir?: string;
  projectRoot?: string;
  onProgress?: (label: string) => void;
}): Promise<string> {
  const channels = listOrderedWeeklySlackSummaryChannelsFromSlack();
  const n = channels.length;
  let sqlitePath = "";

  for (let i = 0; i < n; i++) {
    const ch = channels[i]!;
    options?.onProgress?.(`Archiving #${ch.name} (${i + 1}/${n})…`);
    sqlitePath = await archiveOneWeeklySlackSummaryChannel(ch, {
      archiveDir: options?.archiveDir,
      projectRoot: options?.projectRoot,
      onProgress: options?.onProgress,
      clearArchiveFirst: i === 0,
      pauseAfter: i < n - 1,
    });
  }

  return sqlitePath;
}

export type ResolvedWeeklySlackChannel = {
  channelName: string;
  channelId: string;
};

/** Resolve one weekly channel in an open archive DB (partial archives are OK). */
export function resolveWeeklySlackChannelInArchive(
  db: SqliteQuery,
  channelName: string,
  /** Slack channel id from `slackdump list` — used when name lookup is ambiguous. */
  slackChannelId?: string,
): ResolvedWeeklySlackChannel | null {
  const description = slackChannelId?.trim() ? `(${slackChannelId.trim()})` : null;
  const resolved = resolveSlackChannelForPod(db, channelName, description);
  if (!resolved) return null;
  return {
    channelName,
    channelId: resolved.channelId,
  };
}

export function resolveWeeklySlackChannelsInArchive(
  sqlitePath: string,
): ResolvedWeeklySlackChannel[] {
  const db = new Database(sqlitePath, { readonly: true });
  try {
    const out: ResolvedWeeklySlackChannel[] = [];
    const missing: string[] = [];
    for (const channelName of WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES) {
      const resolved = resolveWeeklySlackChannelInArchive(db, channelName);
      if (!resolved) missing.push(channelName);
      else out.push(resolved);
    }
    if (missing.length > 0) {
      throw new Error(
        `Channel #${missing[0]} not found in slackdump archive (${sqlitePath}). Run with "Refresh from Slack" first.`,
      );
    }
    return out;
  } finally {
    db.close();
  }
}
