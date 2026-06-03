import type { PodMemberRole } from "@/generated/prisma/enums";
import { PodMemberRole as PodMemberRoleEnum } from "@/generated/prisma/enums";
import type { PrismaClient } from "@/generated/prisma/client";
import { parseCsvToRows } from "@/lib/dataset/csv-rfc4180";
import { podDisplayNameFromSlackChannel } from "@/lib/mentorship-slack-channels";
import type { MentoringChannelMemberRow } from "@/lib/slackdump-mentoring-export";
import {
  normalizeCanonicalUserKeyString,
  type UserDirectoryEntry,
} from "@/lib/users-directory-keys";

export type MentorshipSlackImportOptions = {
  /** Slack user ids (U…) always imported as MENTOR. */
  mentorSlackUserIds?: string[];
  /** Per channel id: mentors parsed from Slack messages (`mentors:` block, etc.). */
  mentorSlackIdsByChannel?: Map<string, Set<string>>;
  /**
   * When a channel has message-derived mentors, only those users are MENTOR
   * (skip cross-pod / fleet-team heuristics for that channel).
   */
  preferMessageMentors?: boolean;
  /** Appearances across mentoring pods → MENTOR (default: 4). */
  crossPodMentorThreshold?: number;
  /** Channel name regex; members default to MENTOR in matching pods. */
  mentorChannelPattern?: RegExp;
  /**
   * When true (default), Slack users in multiple mentoring channels are omitted from a pod
   * unless they appear as mentors in that channel's messages (`mentors:` block, etc.).
   */
  excludeMultiPodUnlessChannelMentor?: boolean;
};

export type PlannedPodMember = {
  userKey: string;
  role: PodMemberRole;
  slackUserId: string;
  slackUsername: string;
  realName: string | null;
  email: string | null;
  directoryMatched: boolean;
};

export type PlannedPod = {
  podName: string;
  description: string;
  slackChannelId: string;
  slackChannelName: string;
  members: PlannedPodMember[];
};

export type MentorshipSlackImportPlan = {
  pods: PlannedPod[];
  stats: {
    channelCount: number;
    memberRows: number;
    uniqueMembers: number;
    mentorAssignments: number;
    menteeAssignments: number;
    directoryMatched: number;
    /** CSV rows skipped: multi-pod Slack member not a message-mentor in this channel. */
    skippedMultiPodMembers: number;
  };
};

/** Slack channels where every member is treated as MENTOR (e.g. staff / lead pod). */
const DEFAULT_MENTOR_CHANNEL = /fleet-team/i;

export function parseMentoringChannelMembersCsv(
  content: string,
): MentoringChannelMemberRow[] {
  const rows = parseCsvToRows(content.trim());
  if (rows.length < 2) return [];

  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const idx = {
    channelId: header.indexOf("channel_id"),
    channelName: header.indexOf("channel_name"),
    userId: header.indexOf("user_id"),
    slackUsername: header.indexOf("slack_username"),
    realName: header.indexOf("real_name"),
    email: header.indexOf("email"),
  };
  if (
    idx.channelId < 0 ||
    idx.channelName < 0 ||
    idx.userId < 0 ||
    idx.slackUsername < 0
  ) {
    throw new Error(
      "CSV must include channel_id, channel_name, user_id, and slack_username columns",
    );
  }

  const out: MentoringChannelMemberRow[] = [];
  for (const row of rows.slice(1)) {
    const channelId = row[idx.channelId]?.trim();
    const channelName = row[idx.channelName]?.trim();
    const userId = row[idx.userId]?.trim();
    const slackUsername = row[idx.slackUsername]?.trim();
    if (!channelId || !channelName || !userId || !slackUsername) continue;
    const realName =
      idx.realName >= 0 ? row[idx.realName]?.trim() || null : null;
    const email = idx.email >= 0 ? row[idx.email]?.trim() || null : null;
    out.push({
      channelId,
      channelName,
      userId,
      slackUsername,
      realName,
      email,
    });
  }
  return out;
}

export function podNameFromSlackChannel(channelName: string): string {
  return podDisplayNameFromSlackChannel(channelName);
}

export function podDescriptionFromSlackChannel(
  channelId: string,
  channelName: string,
): string {
  return `Slack channel #${channelName} (${channelId})`;
}

export function resolveUserKeyForSlackMember(
  row: MentoringChannelMemberRow,
  directory: UserDirectoryEntry[],
): { userKey: string; directoryMatched: boolean } {
  const email = row.email?.trim().toLowerCase();
  if (email) {
    const byEmail = directory.find(
      (d) =>
        d.key === `email:${email}` ||
        d.contactEmail?.trim().toLowerCase() === email,
    );
    if (byEmail) {
      return { userKey: byEmail.key, directoryMatched: true };
    }
    return {
      userKey: normalizeCanonicalUserKeyString(`email:${email}`),
      directoryMatched: false,
    };
  }

  const slackId = row.userId.trim().toLowerCase();
  const byId = directory.find((d) => d.key === `id:${slackId}`);
  if (byId) {
    return { userKey: byId.key, directoryMatched: true };
  }

  const realName = row.realName?.trim();
  if (realName) {
    const lower = realName.toLowerCase();
    const byDisplay = directory.find(
      (d) => d.displayName.trim().toLowerCase() === lower,
    );
    if (byDisplay) {
      return { userKey: byDisplay.key, directoryMatched: true };
    }
    const byNameKey = directory.find((d) => d.key === `name:${lower}`);
    if (byNameKey) {
      return { userKey: byNameKey.key, directoryMatched: true };
    }
    return {
      userKey: normalizeCanonicalUserKeyString(`name:${lower}`),
      directoryMatched: false,
    };
  }

  return {
    userKey: normalizeCanonicalUserKeyString(`id:${slackId}`),
    directoryMatched: false,
  };
}

function countPodsPerSlackUser(rows: MentoringChannelMemberRow[]): Map<string, number> {
  const podsByUser = new Map<string, Set<string>>();
  for (const r of rows) {
    const uid = r.userId.trim().toLowerCase();
    const set = podsByUser.get(uid) ?? new Set<string>();
    set.add(r.channelId);
    podsByUser.set(uid, set);
  }
  const counts = new Map<string, number>();
  for (const [uid, set] of podsByUser) {
    counts.set(uid, set.size);
  }
  return counts;
}

/** Pod count keyed by resolved user key (e.g. same email across channels). */
export function countPodsPerUserKey(
  rows: MentoringChannelMemberRow[],
  directory: UserDirectoryEntry[],
): Map<string, number> {
  const podsByKey = new Map<string, Set<string>>();
  for (const r of rows) {
    const { userKey } = resolveUserKeyForSlackMember(r, directory);
    const set = podsByKey.get(userKey) ?? new Set<string>();
    set.add(r.channelId);
    podsByKey.set(userKey, set);
  }
  const counts = new Map<string, number>();
  for (const [key, set] of podsByKey) {
    counts.set(key, set.size);
  }
  return counts;
}

function isChannelMessageMentor(
  slackUserId: string,
  channelId: string,
  options: MentorshipSlackImportOptions,
): boolean {
  const uid = slackUserId.trim().toLowerCase();
  const channelMentors = options.mentorSlackIdsByChannel?.get(channelId);
  return channelMentors?.has(uid) ?? false;
}

/**
 * Multi-pod Slack members (e.g. ops staff in every channel) are excluded unless
 * they are named as mentors in that pod's Slack messages.
 */
export function shouldIncludeSlackMemberInPod(
  row: MentoringChannelMemberRow,
  userKey: string,
  podCountByUserKey: Map<string, number>,
  options: MentorshipSlackImportOptions,
): boolean {
  const excludeMulti =
    options.excludeMultiPodUnlessChannelMentor ?? true;
  if (!excludeMulti) return true;

  const podCount = podCountByUserKey.get(userKey) ?? 1;
  if (podCount <= 1) return true;

  return isChannelMessageMentor(row.userId, row.channelId, options);
}

export function inferPodMemberRole(
  slackUserId: string,
  channelId: string,
  channelName: string,
  podCountForUser: number,
  options: MentorshipSlackImportOptions,
): PodMemberRole {
  const globalMentorIds = new Set(
    (options.mentorSlackUserIds ?? []).map((id) => id.trim().toLowerCase()),
  );
  const uid = slackUserId.trim().toLowerCase();
  const threshold = options.crossPodMentorThreshold ?? 4;
  const channelPattern = options.mentorChannelPattern ?? DEFAULT_MENTOR_CHANNEL;
  const preferMessage = options.preferMessageMentors ?? true;
  const channelMentors = options.mentorSlackIdsByChannel?.get(channelId);

  if (globalMentorIds.has(uid)) return PodMemberRoleEnum.MENTOR;

  if (preferMessage && channelMentors && channelMentors.size > 0) {
    return channelMentors.has(uid)
      ? PodMemberRoleEnum.MENTOR
      : PodMemberRoleEnum.MENTEE;
  }

  if (channelPattern.test(channelName)) return PodMemberRoleEnum.MENTOR;
  if (podCountForUser >= threshold) return PodMemberRoleEnum.MENTOR;
  return PodMemberRoleEnum.MENTEE;
}

export function buildMentorshipSlackImportPlan(
  rows: MentoringChannelMemberRow[],
  directory: UserDirectoryEntry[],
  options: MentorshipSlackImportOptions = {},
): MentorshipSlackImportPlan {
  const podCountByUser = countPodsPerSlackUser(rows);
  const podCountByUserKey = countPodsPerUserKey(rows, directory);
  const byChannel = new Map<string, MentoringChannelMemberRow[]>();

  for (const row of rows) {
    const list = byChannel.get(row.channelId) ?? [];
    list.push(row);
    byChannel.set(row.channelId, list);
  }

  const pods: PlannedPod[] = [];
  let mentorAssignments = 0;
  let menteeAssignments = 0;
  let directoryMatched = 0;
  let skippedMultiPodMembers = 0;

  for (const [, channelRows] of [...byChannel.entries()].sort((a, b) =>
    (a[1][0]?.channelName ?? "").localeCompare(b[1][0]?.channelName ?? ""),
  )) {
    const first = channelRows[0]!;
    const memberMap = new Map<string, PlannedPodMember>();

    for (const row of channelRows) {
      const { userKey, directoryMatched: matched } = resolveUserKeyForSlackMember(
        row,
        directory,
      );

      if (
        !shouldIncludeSlackMemberInPod(row, userKey, podCountByUserKey, options)
      ) {
        skippedMultiPodMembers += 1;
        continue;
      }

      if (matched) directoryMatched += 1;

      const podCount = podCountByUser.get(row.userId.trim().toLowerCase()) ?? 1;
      const role = inferPodMemberRole(
        row.userId,
        row.channelId,
        row.channelName,
        podCount,
        options,
      );
      if (role === PodMemberRoleEnum.MENTOR) mentorAssignments += 1;
      else menteeAssignments += 1;

      memberMap.set(userKey, {
        userKey,
        role,
        slackUserId: row.userId,
        slackUsername: row.slackUsername,
        realName: row.realName,
        email: row.email,
        directoryMatched: matched,
      });
    }

    pods.push({
      podName: podNameFromSlackChannel(first.channelName),
      description: podDescriptionFromSlackChannel(
        first.channelId,
        first.channelName,
      ),
      slackChannelId: first.channelId,
      slackChannelName: first.channelName,
      members: [...memberMap.values()].sort((a, b) => {
        if (a.role !== b.role) {
          return a.role === PodMemberRoleEnum.MENTOR ? -1 : 1;
        }
        return a.userKey.localeCompare(b.userKey);
      }),
    });
  }

  const uniqueMembers = new Set(rows.map((r) => r.userId.trim().toLowerCase())).size;

  return {
    pods,
    stats: {
      channelCount: pods.length,
      memberRows: rows.length,
      uniqueMembers,
      mentorAssignments,
      menteeAssignments,
      directoryMatched,
      skippedMultiPodMembers,
    },
  };
}

export type ApplyMentorshipSlackImportResult = {
  podsCreated: number;
  podsUpdated: number;
  membershipsUpserted: number;
  membershipsRemoved: number;
};

export async function applyMentorshipSlackImportPlan(
  prisma: PrismaClient,
  plan: MentorshipSlackImportPlan,
  options?: { replaceAll?: boolean; syncMembers?: boolean },
): Promise<ApplyMentorshipSlackImportResult> {
  const replaceAll = options?.replaceAll ?? false;
  const syncMembers = options?.syncMembers ?? true;

  let podsCreated = 0;
  let podsUpdated = 0;
  let membershipsUpserted = 0;
  let membershipsRemoved = 0;

  await prisma.$transaction(async (tx) => {
    if (replaceAll) {
      await tx.podMembership.deleteMany();
      await tx.mentorshipPod.deleteMany();
    }

    for (const planned of plan.pods) {
      const existing = await tx.mentorshipPod.findFirst({
        where: { name: planned.podName },
      });

      let podId: string;
      if (existing) {
        await tx.mentorshipPod.update({
          where: { id: existing.id },
          data: { description: planned.description },
        });
        podId = existing.id;
        podsUpdated += 1;
      } else {
        const created = await tx.mentorshipPod.create({
          data: {
            name: planned.podName,
            description: planned.description,
          },
        });
        podId = created.id;
        podsCreated += 1;
      }

      const desiredKeys = new Set(planned.members.map((m) => m.userKey));

      if (syncMembers && existing) {
        const removed = await tx.podMembership.deleteMany({
          where: {
            podId,
            userKey: { notIn: [...desiredKeys] },
          },
        });
        membershipsRemoved += removed.count;
      }

      for (const member of planned.members) {
        await tx.podMembership.upsert({
          where: {
            podId_userKey: { podId, userKey: member.userKey },
          },
          create: {
            podId,
            userKey: member.userKey,
            role: member.role,
          },
          update: { role: member.role },
        });
        membershipsUpserted += 1;
      }
    }
  });

  return {
    podsCreated,
    podsUpdated,
    membershipsUpserted,
    membershipsRemoved,
  };
}
