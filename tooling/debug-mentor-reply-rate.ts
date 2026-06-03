#!/usr/bin/env npx tsx
/**
 * Debug mentor Slack ID resolution vs DB mentors for one pod.
 *   npx tsx tooling/debug-mentor-reply-rate.ts wolfpack
 */
import "dotenv/config";
import { existsSync } from "node:fs";
import Database from "better-sqlite3";

import {
  defaultMentoringChannelMembersCsvPath,
  filterChannelMemberRows,
  loadMentoringChannelMembersCsv,
} from "@/lib/mentorship-channel-roster";
import { resolveSlackChannelForPod } from "@/lib/mentorship-slack-channel";
import {
  loadPodSlackEngagement,
  resolveMentorSlackUserIds,
} from "@/lib/mentorship-slack-engagement";
import {
  mentorSlackIdsByChannelMap,
  queryMentoringChannelMentorsFromMessages,
} from "@/lib/mentorship-slack-mentors";
import { prisma } from "@/lib/prisma";
import { resolveSlackdumpSqlitePath } from "@/lib/slackdump-mentoring-export";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

async function main() {
  const podName = process.argv[2]?.trim() || "wolfpack";
  const pod = await prisma.mentorshipPod.findFirst({
    where: { name: podName },
    include: { members: true },
  });
  if (!pod) {
    console.error(`Pod not found: ${podName}`);
    process.exit(1);
  }

  const dbMentors = pod.members.filter((m) => m.role === "MENTOR");
  console.log(`Pod: ${pod.name} (${pod.id})`);
  console.log(`DB MENTOR memberships: ${dbMentors.length}`);
  for (const m of dbMentors) console.log(`  ${m.userKey}`);

  const sqlitePath = resolveSlackdumpSqlitePath();
  const db = new Database(sqlitePath, { readonly: true });
  try {
    const channel = resolveSlackChannelForPod(db, pod.name, pod.description);
    if (!channel) {
      console.error("No Slack channel resolved");
      process.exit(1);
    }
    console.log(`\nSlack channel: ${channel.channelName} (${channel.channelId})`);

    const mentorKeys = dbMentors.map((m) => m.userKey);
    const channelRows = existsSync(defaultMentoringChannelMembersCsvPath())
      ? filterChannelMemberRows(loadMentoringChannelMembersCsv(), {
          channelId: channel.channelId,
          channelName: channel.channelName,
        })
      : [];
    console.log(`Channel CSV rows: ${channelRows.length}`);

    const fromMessages = mentorSlackIdsByChannelMap(
      queryMentoringChannelMentorsFromMessages(db),
    ).get(channel.channelId);
    console.log(
      `\nSlack intro/message mentors: ${fromMessages ? [...fromMessages].join(", ") : "(none)"}`,
    );

    const mentorIds = resolveMentorSlackUserIds(db, channel.channelId, mentorKeys, {
      channelName: channel.channelName,
      channelMemberRows: channelRows,
    });
    console.log(
      `\nResolved mentor Slack IDs (union): ${[...mentorIds].sort().join(", ") || "(none)"}`,
    );

    for (const m of dbMentors) {
      const email = m.userKey.startsWith("email:")
        ? m.userKey.slice(6).toLowerCase()
        : null;
      const inCsv = email
        ? channelRows.find((r) => r.email?.trim().toLowerCase() === email)
        : undefined;
      const slackId = inCsv?.userId.toUpperCase();
      const inSet = slackId ? mentorIds.has(slackId) : false;
      console.log(
        `  ${m.userKey} → CSV ${inCsv ? slackId + " " + (inCsv.realName ?? "") : "MISSING"} → in mentor set: ${inSet}`,
      );
    }

    const snap = loadPodSlackEngagement({
      podName: pod.name,
      podDescription: pod.description,
      mentorUserKeys: mentorKeys,
      podMembers: pod.members.map((m) => ({
        userKey: m.userKey,
        role: m.role as "MENTOR" | "MENTEE",
      })),
      podMemberUserKeys: pod.members.map((m) => m.userKey),
    });
    for (const w of snap.mentorReply) {
      console.log(
        `\n${w.windowDays}d mentor reply: ${w.mentorRepliedThreads}/${w.menteeStartedThreads} = ${w.replyRatePercent ?? "n/a"}%`,
      );
    }
  } finally {
    db.close();
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
