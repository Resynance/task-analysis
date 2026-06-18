#!/usr/bin/env npx tsx
/**
 * Archive #offboarding-task-designers via slackdump.
 *
 *   npm run offboarding-review:slack-fetch
 *   npm run offboarding-review:slack-fetch -- --full
 */
import "dotenv/config";
import {
  defaultOffboardingReviewSlackSqlitePath,
  fetchOffboardingReviewSlackArchive,
} from "@/lib/offboarding-review-slackdump";

async function main(): Promise<void> {
  const forceFullRefresh = process.argv.includes("--full");
  const result = await fetchOffboardingReviewSlackArchive({
    forceFullRefresh,
    onProgress: (label) => console.log(label),
  });
  console.log(
    `\nArchive ${result.incremental ? "updated" : "created"} at ${result.sqlitePath}.`,
  );
  console.log(`Default path: ${defaultOffboardingReviewSlackSqlitePath()}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
