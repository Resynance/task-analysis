import type { PrismaClient } from "@/generated/prisma/client";
import Database from "better-sqlite3";
import { existsSync } from "node:fs";
import path from "node:path";
import {
  defaultMentoringChannelMembersCsvPath,
  loadMentoringChannelMembersCsv,
} from "@/lib/mentorship-channel-roster";
import {
  defaultPodMentorsCsvPath,
  syncPodMentorsFromCsv,
} from "@/lib/mentorship-pod-mentors-sync";
import { parseSlackChannelIdFromPodDescription } from "@/lib/mentorship-slack-channel";
import {
  podDisplayNameFromSlackChannel,
  podNumberForPodDisplayName,
  podNumberForSlackChannelName,
} from "@/lib/mentorship-slack-channels";
import { buildMentorshipSlackImportPlan, type MentorshipSlackImportPlan } from "@/lib/mentorship-slack-import";
import {
  mentorSlackIdsByChannelMap,
  queryMentoringChannelMentorsFromMessages,
} from "@/lib/mentorship-slack-mentors";
import { resolveSlackdumpSqlitePath } from "@/lib/slackdump-mentoring-export";
import { PodMemberRole } from "@/generated/prisma/enums";
import { buildUserDirectory } from "@/lib/users-directory";
import { loadUserDisplayNames, loadUserLookupProfiles } from "@/lib/users-lookup";

export type SyncPodRosterResult = {
  podId: string;
  podName: string;
  beforeCount: number;
  afterCount: number;
  removed: number;
  upserted: number;
  plannedMentors: number;
  plannedMentees: number;
  dryRun: boolean;
  mentorsSync?: Awaited<ReturnType<typeof syncPodMentorsFromCsv>>;
};

function resolveSqlitePath(explicit?: string): string | null {
  if (explicit?.trim()) {
    const p = path.resolve(explicit.trim());
    return existsSync(p) ? p : null;
  }
  const archive = path.join(
    process.cwd(),
    "mentorship",
    "slackdump-archive",
    "slackdump.sqlite",
  );
  if (existsSync(archive)) return archive;
  try {
    return resolveSlackdumpSqlitePath();
  } catch {
    return null;
  }
}

async function buildImportPlanForRows(
  prisma: PrismaClient,
  csvPath: string,
  sqlitePath: string | null,
): Promise<MentorshipSlackImportPlan> {
  const rows = loadMentoringChannelMembersCsv(csvPath);
  if (rows.length === 0) {
    throw new Error(`No rows in ${csvPath}`);
  }

  let mentorSlackIdsByChannel: Map<string, Set<string>> | undefined;
  if (sqlitePath) {
    const db = new Database(sqlitePath, { readonly: true, fileMustExist: true });
    try {
      mentorSlackIdsByChannel = mentorSlackIdsByChannelMap(
        queryMentoringChannelMentorsFromMessages(db),
      );
    } finally {
      db.close();
    }
  }

  const nameByUserId = loadUserDisplayNames();
  const directory = await buildUserDirectory(prisma, nameByUserId);

  return buildMentorshipSlackImportPlan(rows, directory, {
    mentorSlackIdsByChannel,
    preferMessageMentors: true,
    /** Full channel roster — do not drop multi-pod staff when pruning membership. */
    excludeMultiPodUnlessChannelMentor: false,
    crossPodMentorThreshold: 999,
  });
}

/**
 * Align a pod's DB membership with the Slack channel roster in mentoring_channel_members.csv.
 * Removes members not on the channel roster; upserts roles from Slack mentor detection.
 */
export async function syncPodMembershipToSlackRoster(
  prisma: PrismaClient,
  input: { podId?: string; podName?: string },
  options?: {
    csvPath?: string;
    sqlitePath?: string;
    dryRun?: boolean;
  },
): Promise<SyncPodRosterResult> {
  const podId = input.podId?.trim();
  const podName = input.podName?.trim();
  if (!podId && !podName) {
    throw new Error("Provide podId or podName");
  }

  const pod = await prisma.mentorshipPod.findFirst({
    where: podId ? { id: podId } : { name: podName },
    include: { members: true },
  });
  if (!pod) {
    throw new Error(
      podId ? `Pod not found: ${podId}` : `Pod not found: ${podName}`,
    );
  }

  const csvPath = options?.csvPath ?? defaultMentoringChannelMembersCsvPath();
  const sqlitePath = resolveSqlitePath(options?.sqlitePath);
  const plan = await buildImportPlanForRows(prisma, csvPath, sqlitePath);
  const planned = plan.pods.find(
    (p) =>
      p.podName === pod.name ||
      p.slackChannelName === pod.name ||
      podDisplayNameFromSlackChannel(p.slackChannelName) === pod.name,
  );
  if (!planned) {
    const channelId = parseSlackChannelIdFromPodDescription(pod.description);
    throw new Error(
      `No CSV rows for pod "${pod.name}"${channelId ? ` (${channelId})` : ""}. Run mentorship:slack-members --fetch.`,
    );
  }

  const beforeCount = pod.members.length;
  const dryRun = options?.dryRun ?? false;

  if (dryRun) {
    return {
      podId: pod.id,
      podName: pod.name,
      beforeCount,
      afterCount: planned.members.length,
      removed: Math.max(0, beforeCount - planned.members.length),
      upserted: planned.members.length,
      plannedMentors: planned.members.filter((m) => m.role === "MENTOR").length,
      plannedMentees: planned.members.filter((m) => m.role === "MENTEE").length,
      dryRun: true,
    };
  }

  const desiredKeys = new Set(planned.members.map((m) => m.userKey));
  const removed = await prisma.podMembership.deleteMany({
    where: {
      podId: pod.id,
      userKey: { notIn: [...desiredKeys] },
    },
  });

  let upserted = 0;
  for (const member of planned.members) {
    await prisma.podMembership.upsert({
      where: { podId_userKey: { podId: pod.id, userKey: member.userKey } },
      create: {
        podId: pod.id,
        userKey: member.userKey,
        role: PodMemberRole.MENTEE,
      },
      update: { role: PodMemberRole.MENTEE },
    });
    upserted += 1;
  }

  let mentorsSync: Awaited<ReturnType<typeof syncPodMentorsFromCsv>> | undefined;
  const podNumber =
    podNumberForSlackChannelName(pod.name) ??
    podNumberForPodDisplayName(pod.name);
  if (podNumber != null && existsSync(defaultPodMentorsCsvPath())) {
    const profiles = loadUserLookupProfiles();
    mentorsSync = await syncPodMentorsFromCsv(prisma, {
      profiles,
      podNumbers: [podNumber],
    });
  }

  const mentorCount =
    mentorsSync?.pods[0]?.mentorsSet ??
    planned.members.filter((m) => m.role === "MENTOR").length;

  return {
    podId: pod.id,
    podName: pod.name,
    beforeCount,
    afterCount: planned.members.length,
    removed: removed.count,
    upserted,
    plannedMentors: mentorCount,
    plannedMentees: planned.members.length - mentorCount,
    dryRun: false,
    mentorsSync,
  };
}
