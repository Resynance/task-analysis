#!/usr/bin/env npx tsx
/**
 * Sync one pod's DB membership to its Slack channel roster (CSV + mentor detection).
 *
 * Usage:
 *   npm run mentorship:sync-pod-roster -- --pod wolfpack
 *   npm run mentorship:sync-pod-roster -- --pod-id cmpbx8bjm001sxambf5umclpr --dry-run
 */
import "dotenv/config";
import { syncPodMembershipToSlackRoster } from "@/lib/mentorship-pod-roster-sync";
import { prisma } from "@/lib/prisma";

function parseArgs(argv: string[]) {
  const out = {
    podId: "",
    podName: "",
    csv: "",
    sqlite: "",
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--pod" && argv[i + 1]) out.podName = argv[++i];
    else if (a === "--pod-id" && argv[i + 1]) out.podId = argv[++i];
    else if (a === "--csv" && argv[i + 1]) out.csv = argv[++i];
    else if (a === "--sqlite" && argv[i + 1]) out.sqlite = argv[++i];
    else if (a === "--dry-run") out.dryRun = true;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.podId && !args.podName) {
    console.error("Provide --pod <channel name> or --pod-id <id>");
    process.exit(1);
  }

  const result = await syncPodMembershipToSlackRoster(
    prisma,
    { podId: args.podId || undefined, podName: args.podName || undefined },
    {
      csvPath: args.csv || undefined,
      sqlitePath: args.sqlite || undefined,
      dryRun: args.dryRun,
    },
  );

  console.log(
    `${result.dryRun ? "[dry-run] " : ""}${result.podName}: ${result.beforeCount} → ${result.afterCount} members`,
  );
  console.log(
    `  removed ${result.removed}, upserted ${result.upserted}; ${result.plannedMentors} mentor(s), ${result.plannedMentees} mentee(s)`,
  );
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
