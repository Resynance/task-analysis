#!/usr/bin/env npx tsx
/**
 * Refresh all project slackdump archives (incremental resume where supported).
 *
 *   npm run slack-archives:refresh
 *   npm run slack-archives:refresh -- --only weekly-slack-summary,offboarding-review
 *
 * Schedule daily at 01:00 (local time):
 *   ./tooling/install-slack-archives-schedule.sh install
 */
import "dotenv/config";
import {
  runSlackArchiveRefreshes,
  type SlackArchiveRefreshTaskId,
} from "@/lib/slack-archives-refresh";

function parseOnlyArg(argv: string[]): SlackArchiveRefreshTaskId[] | undefined {
  const onlyEquals = argv.find((arg) => arg.startsWith("--only="));
  if (onlyEquals) {
    return onlyEquals
      .slice("--only=".length)
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean) as SlackArchiveRefreshTaskId[];
  }

  const onlyIndex = argv.indexOf("--only");
  if (onlyIndex >= 0 && argv[onlyIndex + 1]) {
    return argv[onlyIndex + 1]!
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean) as SlackArchiveRefreshTaskId[];
  }

  return undefined;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const taskIds = parseOnlyArg(argv);

  console.log(
    taskIds?.length
      ? `Refreshing slack archives: ${taskIds.join(", ")}`
      : "Refreshing all project slack archives…",
  );
  console.log(`Started ${new Date().toISOString()}\n`);

  const summary = await runSlackArchiveRefreshes({
    taskIds,
    onProgress: (message) => console.log(message),
  });

  console.log("\nSummary:");
  for (const result of summary.results) {
    const durationSec = (result.durationMs / 1000).toFixed(1);
    if (result.ok) {
      console.log(
        `  ✓ ${result.label} (${durationSec}s)${result.sqlitePath ? ` → ${result.sqlitePath}` : ""}${result.detail ? ` · ${result.detail}` : ""}`,
      );
    } else {
      console.log(`  ✗ ${result.label} (${durationSec}s) · ${result.error}`);
    }
  }

  console.log(
    `\nDone ${summary.finishedAtIso}: ${summary.successCount} succeeded, ${summary.failureCount} failed.`,
  );

  if (summary.failureCount > 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
