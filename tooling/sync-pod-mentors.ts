#!/usr/bin/env npx tsx
/**
 * Apply mentor roles from mentorship/pod_mentors.csv (Name, Email, Pod).
 *
 * Usage:
 *   npm run mentorship:sync-pod-mentors
 *   npm run mentorship:sync-pod-mentors -- --csv "/path/to/mentors.csv" --dry-run
 */
import "dotenv/config";
import { syncPodMentorsFromCsv } from "@/lib/mentorship-pod-mentors-sync";
import { prisma } from "@/lib/prisma";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

function parseArgs(argv: string[]) {
  const out = { csv: "", dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--csv" && argv[i + 1]) out.csv = argv[++i];
    else if (a === "--dry-run") out.dryRun = true;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const profiles = loadUserLookupProfiles();
  const result = await syncPodMentorsFromCsv(prisma, {
    csvPath: args.csv || undefined,
    profiles,
    dryRun: args.dryRun,
  });

  console.log(`Pod mentors sync${result.dryRun ? " (dry-run)" : ""}:`);
  for (const pod of result.pods) {
    console.log(
      `  Pod ${pod.podNumber} ${pod.podName}: ${pod.mentorsSet} mentor(s), ${pod.demoted} demoted, ${pod.addedMemberships} new membership(s)`,
    );
    for (const email of pod.mentorEmails) {
      console.log(`    - ${email}`);
    }
  }
  if (!result.dryRun && result.keysReconciled > 0) {
    console.log(`  membership keys reconciled: ${result.keysReconciled}`);
  }
  if (result.dryRun) {
    console.log("\n(dry-run: pass without --dry-run to apply)");
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
