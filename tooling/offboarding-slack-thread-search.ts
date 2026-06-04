#!/usr/bin/env npx tsx
/**
 * Search #offboarding-task-designers slackdump archive for a thread per dashboard user.
 *
 * Usage:
 *   npm run offboarding:slack-thread-search
 */
import "dotenv/config";
import { loadOffboardingReviewDashboard } from "@/lib/offboarding-review";
import { lookupAndSaveOffboardingSlackThreadsForUsers } from "@/lib/offboarding-review-slack-lookup";
import {
  defaultOffboardingReviewSlackArchivePathForUi,
  loadOffboardingReviewSlackArchiveStatus,
} from "@/lib/offboarding-review-slackdump";
import { prisma } from "@/lib/prisma";

async function main(): Promise<void> {
  const archive = loadOffboardingReviewSlackArchiveStatus();
  if (!archive.exists) {
    console.error(
      `No slackdump archive at ${defaultOffboardingReviewSlackArchivePathForUi()}. Run slackdump from the dashboard first.`,
    );
    process.exit(1);
  }

  const dashboard = await loadOffboardingReviewDashboard(prisma, {
    roster: "task_writers",
  });
  if (dashboard.users.length === 0) {
    console.error("No offboarding review users loaded.");
    process.exit(1);
  }

  console.log(
    `Searching ${dashboard.users.length} users against archive (${archive.sqlitePath})…`,
  );

  const snapshots = await lookupAndSaveOffboardingSlackThreadsForUsers(
    dashboard.users.map((user) => ({
      userId: user.userId,
      email: user.csvEmail,
      matchedDisplayName: user.matchedDisplayName,
      csvName: user.csvName,
      csvEmail: user.csvEmail,
    })),
  );

  let found = 0;
  let missing = 0;
  let failed = 0;

  for (const user of dashboard.users) {
    const key = user.userId ?? user.csvEmail ?? user.csvName ?? "unknown";
    const snapshot = snapshots[key];
    const label = user.matchedDisplayName ?? user.csvName ?? user.csvEmail ?? key;

    if (!snapshot) {
      console.log(`  ? ${label} — no snapshot returned`);
      continue;
    }

    if (snapshot.status === "found") {
      found += 1;
      console.log(`  ✓ ${label}`);
      console.log(`    ${snapshot.threadUrl}`);
    } else if (snapshot.status === "not_found") {
      missing += 1;
      console.log(`  – ${label} — no thread found`);
    } else {
      failed += 1;
      console.log(`  ✗ ${label} — ${snapshot.error ?? snapshot.status}`);
    }
  }

  console.log("");
  console.log(`Done: ${found} found, ${missing} not found, ${failed} failed.`);
  console.log("Results saved to projects/offboarding-review/results.json");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
