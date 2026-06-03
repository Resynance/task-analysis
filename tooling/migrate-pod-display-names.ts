#!/usr/bin/env npx tsx
/**
 * Rename mentorship pods from full Slack channel names to local display names
 * (e.g. ext-fleet-mentoring-5-wolfpack → wolfpack).
 *
 *   npm run mentorship:migrate-pod-names
 */
import "dotenv/config";

import { migratePodDisplayNames } from "@/lib/mentorship-pod-display-names";
import { prisma } from "@/lib/prisma";

async function main() {
  const result = await migratePodDisplayNames(prisma);
  if (result.updated === 0) {
    console.log("No pods renamed (already using display names).");
    return;
  }
  console.log(`Renamed ${result.updated} pod(s):`);
  for (const row of result.pods) {
    console.log(`  ${row.from} → ${row.to}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
