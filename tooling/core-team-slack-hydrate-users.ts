#!/usr/bin/env npx tsx
/**
 * Hydrate Slack user profiles (S_USER) for core-team applicant channels.
 *
 * Archives each channel with slackdump `-channel-users` (users.info per member),
 * then merges profiles into the existing archive without re-downloading messages.
 * Fixes Slack Connect / guest users that only appear as raw U… ids.
 *
 * Usage:
 *   npm run core-team-applications:slack-hydrate-users
 */
import "dotenv/config";
import { hydrateCoreTeamSlackUserProfiles } from "@/lib/core-team-slack-user-hydration";

async function main() {
  const result = await hydrateCoreTeamSlackUserProfiles({
    onProgress: (label) => console.log(label),
  });
  console.log(
    `Hydrated user profiles into ${result.targetSqlitePath} (${result.mergedChannelCount} channels).`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
