#!/usr/bin/env npx tsx
/**
 * Archive core team applicant Slack channels via slackdump.
 *
 * Usage:
 *   npm run core-team-applications:slack-fetch
 *   npm run core-team-applications:slack-fetch -- --full
 *   npm run core-team-applications:slack-fetch -- --channels ext-fleet-environment-qa
 *   npm run core-team-applications:slack-fetch -- --channel ext-fleet-task-designers
 *
 * For Slack Connect members missing names, prefer:
 *   npm run core-team-applications:slack-hydrate-users
 */
import "dotenv/config";
import { CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES } from "@/lib/core-team-applications-slack-channels";
import { fetchCoreTeamApplicationsSlackArchive } from "@/lib/core-team-applications-slackdump";

function parseChannelNamesFromArgv(argv: string[]): string[] | undefined {
  const fromEquals = argv
    .filter((arg) => arg.startsWith("--channel="))
    .map((arg) => arg.slice("--channel=".length).trim())
    .filter(Boolean);
  if (fromEquals.length > 0) return fromEquals;

  const channelsEquals = argv.find((arg) => arg.startsWith("--channels="));
  if (channelsEquals) {
    return channelsEquals
      .slice("--channels=".length)
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
  }

  const channelsIndex = argv.indexOf("--channels");
  if (channelsIndex >= 0 && argv[channelsIndex + 1]) {
    return argv[channelsIndex + 1]!
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
  }

  const channelIndex = argv.indexOf("--channel");
  if (channelIndex >= 0 && argv[channelIndex + 1]) {
    return [argv[channelIndex + 1]!.trim()].filter(Boolean);
  }

  return undefined;
}

async function main() {
  const argv = process.argv.slice(2);
  const forceFullRefresh = argv.includes("--full");
  const includeChannelUsers =
    argv.includes("--channel-users") ||
    process.env.SLACKDUMP_CORE_TEAM_CHANNEL_USERS === "1";
  const channelNames = parseChannelNamesFromArgv(argv);

  const result = await fetchCoreTeamApplicationsSlackArchive({
    forceFullRefresh,
    includeChannelUsers,
    channelNames,
    onProgress: (label) => console.log(label),
  });
  console.log(
    `Archive ${result.incremental ? "updated" : "created"} at ${result.sqlitePath} (${result.channelCount} channel${result.channelCount === 1 ? "" : "s"}: ${result.channelNames.join(", ")}).`,
  );
  if (!channelNames?.length) {
    console.log(
      `Configured channels: ${CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES.join(", ")}`,
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
