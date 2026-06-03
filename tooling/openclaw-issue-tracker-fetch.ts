#!/usr/bin/env npx tsx
/**
 * Fetch Slack archive for OpenClaw issue tracker (#openclaw-task-writing-sprint).
 * First run: full archive. Later runs: slackdump resume (incremental).
 *
 *   npm run openclaw-issue-tracker:fetch
 *   npm run openclaw-issue-tracker:fetch -- --full
 *   npm run openclaw-issue-tracker:fetch-with-users
 *
 * Env (same as weekly Slack summary):
 *   SLACKDUMP_WEEKLY_CHANNEL_USERS=1
 *   SLACKDUMP_OPENCLAW_CHANNEL_USERS=1
 */
import { fetchOpenclawIssueTrackerArchive } from "@/lib/openclaw-issue-tracker-slackdump";

const forceFull = process.argv.includes("--full");
const includeChannelUsers =
  process.argv.includes("--channel-users") ||
  process.env.SLACKDUMP_OPENCLAW_CHANNEL_USERS === "1" ||
  process.env.SLACKDUMP_WEEKLY_CHANNEL_USERS === "1";

async function main(): Promise<void> {
  const { sqlitePath, incremental } = await fetchOpenclawIssueTrackerArchive({
    forceFullRefresh: forceFull || includeChannelUsers,
    includeChannelUsers,
    onProgress: (label) => console.log(label),
  });
  console.log(
    `\nDone (${incremental ? "incremental resume" : "full archive"}${includeChannelUsers ? ", with channel users" : ""}). SQLite: ${sqlitePath}`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
