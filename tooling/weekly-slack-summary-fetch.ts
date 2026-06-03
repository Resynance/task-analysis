#!/usr/bin/env npx tsx
/**
 * Refresh slackdump archive for Weekly Slack Summary channels.
 *
 *   npm run weekly-slack-summary:fetch
 *
 * Writes: weekly-slack-summary/slackdump-archive/slackdump.sqlite (messages only; -files=false).
 * Requires: slackdump CLI with workspace auth (`-load-env` or slackdump config).
 */
import "dotenv/config";
import {
  defaultWeeklySlackSummarySqlitePath,
  fetchWeeklySlackSummaryArchive,
  matchWeeklySlackSummaryChannels,
} from "@/lib/weekly-slack-summary-slackdump";
import { WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES } from "@/lib/weekly-slack-summary-channels";
import { execFileSync } from "node:child_process";

function listChannelsFromSlackdump() {
  const bin = process.env.SLACKDUMP_BIN?.trim() || "slackdump";
  const stdout = execFileSync(
    bin,
    ["list", "channels", "-format", "JSON", "-load-env"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const parsed = JSON.parse(stdout) as Array<{ id?: string; name?: string }>;
  return parsed
    .filter((c) => typeof c.id === "string" && typeof c.name === "string")
    .map((c) => ({ id: c.id!, name: c.name! }));
}

async function main() {
  console.log("Channels to archive:");
  for (const name of WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES) {
    console.log(`  #${name}`);
  }
  const listed = listChannelsFromSlackdump();
  const matched = matchWeeklySlackSummaryChannels(listed);
  console.log(`\nMatched ${matched.length} channels in workspace. Archiving…`);
  const sqlitePath = await fetchWeeklySlackSummaryArchive({
    onProgress: (label) => console.log(label),
  });
  console.log(`\nDone: ${sqlitePath}`);
  console.log(`Default path: ${defaultWeeklySlackSummarySqlitePath()}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
