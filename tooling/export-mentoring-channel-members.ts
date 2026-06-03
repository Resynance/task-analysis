#!/usr/bin/env npx tsx
/**
 * Export Slack channel members for channels whose name contains "mentoring" (configurable).
 *
 * Reads member lists from a slackdump SQLite archive (`CHANNEL_USER` + `S_USER`).
 * Optionally refreshes membership via the slackdump CLI before export.
 *
 * Usage:
 *   npm run mentorship:slack-members
 *   npm run mentorship:slack-members -- --sqlite ~/slackdump_20260502_194647/slackdump.sqlite
 *   npm run mentorship:slack-members -- --fetch --output mentorship/members.csv
 *   npm run mentorship:slack-members -- --pattern mentor --dry-run
 *
 * Options:
 *   --sqlite     Path to slackdump.sqlite (else SLACKDUMP_SQLITE_PATH, ../slackdump-explorer/.env.local, newest ~/slackdump_*)
 *   --output     CSV output path (default: mentorship/mentoring_channel_members.csv)
 *   --pattern    Case-insensitive substring for channel names (default: mentoring)
 *   --fetch      Run `slackdump list channels` + `slackdump archive` for matching channels first
 *   --archive-dir  Output directory when using --fetch (default: mentorship/slackdump-archive)
 *   --dry-run    Print summary only, do not write CSV
 */
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";

import {
  channelMembershipLooksStale,
  filterChannelsByNamePattern,
  mentoringMembersToCsv,
  queryMentoringChannelMemberCounts,
  queryMentoringChannelMembers,
  resolveSlackdumpSqlitePath,
  type SlackChannelListEntry,
} from "@/lib/slackdump-mentoring-export";
import { withSlackdumpApiConfig } from "@/lib/slackdump-api-config";

function parseArgsFromArgv(argv: string[]) {
  const out = {
    sqlite: "",
    output: path.join(process.cwd(), "mentorship", "mentoring_channel_members.csv"),
    pattern: "mentoring",
    fetch: false,
    archiveDir: path.join(process.cwd(), "mentorship", "slackdump-archive"),
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--sqlite" && argv[i + 1]) out.sqlite = argv[++i];
    else if (a === "--output" && argv[i + 1]) out.output = argv[++i];
    else if (a === "--pattern" && argv[i + 1]) out.pattern = argv[++i];
    else if (a === "--fetch") out.fetch = true;
    else if (a === "--archive-dir" && argv[i + 1]) out.archiveDir = argv[++i];
    else if (a === "--dry-run") out.dryRun = true;
  }
  return out;
}

function runSlackdump(args: string[]): string {
  const bin = process.env.SLACKDUMP_BIN?.trim() || "slackdump";
  return execFileSync(bin, withSlackdumpApiConfig(args), {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function listChannelsFromSlackdump(): SlackChannelListEntry[] {
  const stdout = runSlackdump([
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

function archiveChannels(channelIds: string[], archiveDir: string): string {
  mkdirSync(archiveDir, { recursive: true });
  runSlackdump([
    "archive",
    "-o",
    archiveDir,
    "-channel-users",
    "-y",
    "-load-env",
    ...channelIds,
  ]);
  return path.join(archiveDir, "slackdump.sqlite");
}

function summarizeByChannel(
  rows: ReturnType<typeof queryMentoringChannelMembers>,
): { channelName: string; memberCount: number }[] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    counts.set(r.channelName, (counts.get(r.channelName) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([channelName, memberCount]) => ({ channelName, memberCount }))
    .sort((a, b) => a.channelName.localeCompare(b.channelName));
}

async function main() {
  const args = parseArgsFromArgv(process.argv.slice(2));

  let sqlitePath = args.sqlite.trim()
    ? path.resolve(args.sqlite)
    : "";

  if (args.fetch) {
    console.log("Listing Slack channels via slackdump…");
    const channels = listChannelsFromSlackdump();
    const matched = filterChannelsByNamePattern(channels, args.pattern);
    if (matched.length === 0) {
      console.error(
        `No channels matched pattern "${args.pattern}" (${channels.length} channels listed).`,
      );
      process.exit(1);
    }
    console.log(
      `Archiving ${matched.length} channel(s) with member lists to ${args.archiveDir}…`,
    );
    for (const c of matched) {
      console.log(`  ${c.name} (${c.id})`);
    }
    sqlitePath = archiveChannels(
      matched.map((c) => c.id),
      path.resolve(args.archiveDir),
    );
    console.log(`Archive written: ${sqlitePath}`);
  }

  const resolved = sqlitePath || resolveSlackdumpSqlitePath();
  console.log(`Reading: ${resolved}`);

  const db = new Database(resolved, { readonly: true, fileMustExist: true });
  try {
    const memberCounts = queryMentoringChannelMemberCounts(db, args.pattern);
    const stale = memberCounts.filter(channelMembershipLooksStale);
    if (stale.length > 0 && !args.fetch) {
      console.warn(
        `\nWarning: ${stale.length} channel(s) have fewer archived members than Slack reports.`,
      );
      console.warn(
        "Re-run with --fetch to refresh membership from Slack (uses slackdump archive -channel-users):",
      );
      console.warn("  npm run mentorship:slack-members -- --fetch\n");
      for (const c of stale) {
        console.warn(
          `  ${c.channelName}: archived ${c.archivedMemberCount}, Slack reports ${c.slackNumMembers}`,
        );
      }
    }

    const rows = queryMentoringChannelMembers(db, args.pattern);
    const summary = summarizeByChannel(rows);

    console.log(
      `\n${rows.length} member row(s) across ${summary.length} channel(s) matching "${args.pattern}":`,
    );
    for (const s of summary) {
      const counts = memberCounts.find((c) => c.channelName === s.channelName);
      const slackN = counts?.slackNumMembers;
      const suffix =
        slackN != null && slackN !== s.memberCount
          ? ` (Slack: ${slackN})`
          : "";
      console.log(`  ${s.channelName}: ${s.memberCount}${suffix}`);
    }

    if (args.dryRun) {
      console.log("\n(dry-run: CSV not written)");
      return;
    }

    const outPath = path.resolve(args.output);
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, mentoringMembersToCsv(rows), "utf8");
    console.log(`\nWrote ${outPath}`);
  } finally {
    db.close();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
