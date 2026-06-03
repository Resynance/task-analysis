#!/usr/bin/env npx tsx
/**
 * Create / update Mentorship pods from mentoring_channel_members.csv (slackdump export).
 *
 * Mentor roles are read from Slack channel messages when --sqlite is available
 * (default: mentorship/slackdump-archive/slackdump.sqlite, then SLACKDUMP_SQLITE_PATH,
 * then newest ~/slackdump_*). Looks for `mentors:` blocks and welcome posts that
 * introduce mentors.
 *
 * Usage:
 *   npm run mentorship:import-pods
 *   npm run mentorship:import-pods -- --dry-run
 *   npm run mentorship:import-pods -- --sqlite mentorship/slackdump-archive/slackdump.sqlite
 *   npm run mentorship:import-pods -- --heuristic   # old cross-pod / fleet-team rules
 *
 * Options:
 *   --csv                 Input CSV (default: mentorship/mentoring_channel_members.csv)
 *   --sqlite              slackdump.sqlite for message-based mentor detection
 *   --replace             Remove all existing pods before import
 *   --no-sync             Do not remove members missing from CSV on existing pods
 *   --dry-run             Print plan only
 *   --heuristic               Ignore Slack messages; use cross-pod threshold (default 4)
 *   --include-multi-pod-staff   Import every Slack channel member (skip multi-pod filter)
 *   --mentor-ids              Comma-separated Slack user ids (U…) always MENTOR
 *   --cross-pod-threshold     Min channel count for heuristic MENTOR (default: 4)
 */
import "dotenv/config";
import { existsSync } from "node:fs";
import { readFileSync } from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";

import {
  applyMentorshipSlackImportPlan,
  buildMentorshipSlackImportPlan,
  parseMentoringChannelMembersCsv,
} from "@/lib/mentorship-slack-import";
import {
  mentorSlackIdsByChannelMap,
  queryMentoringChannelMentorsFromMessages,
} from "@/lib/mentorship-slack-mentors";
import { prisma } from "@/lib/prisma";
import { resolveSlackdumpSqlitePath } from "@/lib/slackdump-mentoring-export";
import { syncPodMentorsFromCsv } from "@/lib/mentorship-pod-mentors-sync";
import { buildUserDirectory } from "@/lib/users-directory";
import { loadUserDisplayNames, loadUserLookupProfiles } from "@/lib/users-lookup";

function defaultArchiveSqlite(): string {
  return path.join(
    process.cwd(),
    "mentorship",
    "slackdump-archive",
    "slackdump.sqlite",
  );
}

function parseArgs(argv: string[]) {
  const out = {
    csv: path.join(process.cwd(), "mentorship", "mentoring_channel_members.csv"),
    sqlite: "",
    replace: false,
    syncMembers: true,
    dryRun: false,
    heuristic: false,
    includeMultiPodStaff: false,
    mentorIds: [] as string[],
    crossPodThreshold: 4,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--csv" && argv[i + 1]) out.csv = argv[++i];
    else if (a === "--sqlite" && argv[i + 1]) out.sqlite = argv[++i];
    else if (a === "--replace") out.replace = true;
    else if (a === "--no-sync") out.syncMembers = false;
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "--heuristic") out.heuristic = true;
    else if (a === "--include-multi-pod-staff") out.includeMultiPodStaff = true;
    else if (a === "--mentor-ids" && argv[i + 1]) {
      out.mentorIds = argv[++i]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (a === "--cross-pod-threshold" && argv[i + 1]) {
      out.crossPodThreshold = Math.max(1, parseInt(argv[++i], 10) || 4);
    }
  }

  const envMentors = process.env.MENTORSHIP_MENTOR_SLACK_IDS?.trim();
  if (envMentors && out.mentorIds.length === 0) {
    out.mentorIds = envMentors.split(",").map((s) => s.trim()).filter(Boolean);
  }

  return out;
}

function resolveSqliteForImport(explicit: string): string | null {
  if (explicit.trim()) {
    return path.resolve(explicit.trim());
  }
  const archive = defaultArchiveSqlite();
  if (existsSync(archive)) return archive;
  try {
    return resolveSlackdumpSqlitePath();
  } catch {
    return null;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const csvPath = path.resolve(args.csv);
  const content = readFileSync(csvPath, "utf8");
  const rows = parseMentoringChannelMembersCsv(content);
  if (rows.length === 0) {
    console.error(`No rows in ${csvPath}`);
    process.exit(1);
  }

  const sqlitePath = args.heuristic ? null : resolveSqliteForImport(args.sqlite);
  let mentorSlackIdsByChannel: Map<string, Set<string>> | undefined;
  const mentorParseResults: ReturnType<
    typeof queryMentoringChannelMentorsFromMessages
  > = [];

  if (sqlitePath) {
    console.log(`Reading mentor announcements from: ${sqlitePath}`);
    const db = new Database(sqlitePath, { readonly: true, fileMustExist: true });
    try {
      const parsed = queryMentoringChannelMentorsFromMessages(db);
      mentorParseResults.push(...parsed);
      mentorSlackIdsByChannel = mentorSlackIdsByChannelMap(parsed);
    } finally {
      db.close();
    }
    console.log(
      `  Parsed mentors for ${mentorParseResults.length} channel(s) from Slack messages`,
    );
    for (const r of mentorParseResults) {
      console.log(
        `    ${r.channelName}: ${r.mentorSlackUserIds.length} mentor(s) (${r.source})`,
      );
    }
  } else if (!args.heuristic) {
    console.warn(
      "No slackdump.sqlite found; using heuristic mentor rules. Run mentorship:slack-members --fetch first, or pass --sqlite.",
    );
  }

  const nameByUserId = loadUserDisplayNames();
  const directory = await buildUserDirectory(prisma, nameByUserId);

  const plan = buildMentorshipSlackImportPlan(rows, directory, {
    mentorSlackUserIds: args.mentorIds,
    mentorSlackIdsByChannel,
    preferMessageMentors: !args.heuristic,
    excludeMultiPodUnlessChannelMentor: !args.includeMultiPodStaff,
    crossPodMentorThreshold: args.heuristic ? args.crossPodThreshold : 999,
  });

  console.log(`\nPlan from ${csvPath}:`);
  console.log(
    `  ${plan.stats.channelCount} pods, ${plan.stats.memberRows} rows, ${plan.stats.uniqueMembers} unique Slack users`,
  );
  console.log(
    `  roles: ${plan.stats.mentorAssignments} mentor slots, ${plan.stats.menteeAssignments} mentee slots`,
  );
  console.log(
    `  ${plan.stats.directoryMatched} member rows matched /users directory keys`,
  );
  if (plan.stats.skippedMultiPodMembers > 0) {
    console.log(
      `  ${plan.stats.skippedMultiPodMembers} row(s) skipped (multi-pod member, not a message-mentor in that channel)`,
    );
  }

  for (const pod of plan.pods) {
    const mentors = pod.members.filter((m) => m.role === "MENTOR");
    const mentees = pod.members.filter((m) => m.role === "MENTEE");
    const msgMentors = mentorParseResults.find(
      (r) => r.channelId === pod.slackChannelId,
    );
    const sourceNote = msgMentors
      ? ` [Slack: ${msgMentors.source}]`
      : args.heuristic
        ? " [heuristic]"
        : "";
    console.log(
      `\n${pod.podName} — ${mentors.length} mentor(s), ${mentees.length} mentee(s)${sourceNote}`,
    );
    console.log(`  ${pod.description}`);
    for (const m of mentors) {
      console.log(`    [MENTOR] ${m.userKey} (@${m.slackUsername})`);
    }
    for (const m of mentees.slice(0, 8)) {
      console.log(`    [MENTEE] ${m.userKey} (@${m.slackUsername})`);
    }
    if (mentees.length > 8) {
      console.log(`    … and ${mentees.length - 8} more mentees`);
    }
  }

  if (args.dryRun) {
    console.log("\n(dry-run: database unchanged)");
    return;
  }

  const result = await applyMentorshipSlackImportPlan(prisma, plan, {
    replaceAll: args.replace,
    syncMembers: args.syncMembers,
  });

  const mentorsResult = await syncPodMentorsFromCsv(prisma, {
    profiles: loadUserLookupProfiles(),
  });

  console.log("\nApplied to database:");
  console.log(`  pods created: ${result.podsCreated}`);
  console.log(`  pods updated: ${result.podsUpdated}`);
  console.log(`  memberships upserted: ${result.membershipsUpserted}`);
  if (result.membershipsRemoved > 0) {
    console.log(`  memberships removed (sync): ${result.membershipsRemoved}`);
  }
  for (const p of mentorsResult.pods) {
    console.log(
      `  pod ${p.podNumber} mentors from pod_mentors.csv: ${p.mentorsSet} set, ${p.demoted} demoted`,
    );
  }
  console.log("\nOpen /mentorship in the app to review pods.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
