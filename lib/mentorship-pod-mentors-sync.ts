import { readFileSync } from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@/generated/prisma/client";
import { PodMemberRole } from "@/generated/prisma/enums";
import { parseCsvToRows } from "@/lib/dataset/csv-rfc4180";
import {
  mentorshipPodDisplayNameForPodNumber,
  mentorshipSlackChannelForPodNumber,
} from "@/lib/mentorship-slack-channels";
import {
  reconcilePodMembershipUserKeys,
  resolvePodMemberUserKey,
} from "@/lib/mentorship-user-key-resolve";
import {
  loadUserLookupProfiles,
  type UserLookupProfile,
} from "@/lib/users-lookup";

export type PodMentorRow = {
  name: string;
  email: string;
  podNumber: number;
  userKey: string;
};

export type SyncPodMentorsPodResult = {
  podNumber: number;
  podName: string;
  podId: string;
  mentorsSet: number;
  demoted: number;
  addedMemberships: number;
  mentorEmails: string[];
};

export type SyncPodMentorsResult = {
  dryRun: boolean;
  pods: SyncPodMentorsPodResult[];
  keysReconciled: number;
};

const DEFAULT_MENTORS_CSV = path.join(
  process.cwd(),
  "mentorship",
  "pod_mentors.csv",
);

export function defaultPodMentorsCsvPath(projectRoot = process.cwd()): string {
  return path.join(projectRoot, "mentorship", "pod_mentors.csv");
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function parsePodMentorsCsv(content: string): PodMentorRow[] {
  const rows = parseCsvToRows(content.trim());
  if (rows.length < 2) return [];

  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const emailIdx = header.indexOf("email");
  const podIdx = header.indexOf("pod");
  const nameIdx = header.indexOf("name");
  if (emailIdx < 0 || podIdx < 0) {
    throw new Error("pod_mentors.csv must include Name, Email, and Pod columns");
  }

  const out: PodMentorRow[] = [];
  for (const row of rows.slice(1)) {
    const email = normalizeEmail(row[emailIdx] ?? "");
    const podNumber = Number.parseInt((row[podIdx] ?? "").trim(), 10);
    if (!email || !Number.isFinite(podNumber) || podNumber < 1) continue;
    const name = nameIdx >= 0 ? (row[nameIdx]?.trim() ?? "") : "";
    out.push({ name, email, podNumber, userKey: "" });
  }
  return out;
}

export function groupPodMentorsByPod(
  rows: PodMentorRow[],
  profiles: UserLookupProfile[],
): Map<number, PodMentorRow[]> {
  const byPod = new Map<number, PodMentorRow[]>();
  for (const row of rows) {
    const userKey = resolvePodMemberUserKey(row.email, profiles);
    const entry: PodMentorRow = { ...row, userKey };
    const list = byPod.get(row.podNumber) ?? [];
    list.push(entry);
    byPod.set(row.podNumber, list);
  }
  return byPod;
}

/**
 * Set pod mentor roles from `mentorship/pod_mentors.csv` (or custom path).
 * Promotes listed emails to MENTOR; demotes any other MENTOR in the same pod to MENTEE.
 */
export async function syncPodMentorsFromCsv(
  prisma: PrismaClient,
  options?: {
    csvPath?: string;
    profiles?: UserLookupProfile[];
    dryRun?: boolean;
    reconcileKeys?: boolean;
    /** When set, only update these pod numbers from the CSV. */
    podNumbers?: number[];
  },
): Promise<SyncPodMentorsResult> {
  const csvPath = options?.csvPath ?? defaultPodMentorsCsvPath();
  const content = readFileSync(csvPath, "utf8");
  const parsed = parsePodMentorsCsv(content);
  const profiles = options?.profiles ?? loadUserLookupProfiles();
  let byPod = groupPodMentorsByPod(parsed, profiles);
  if (options?.podNumbers?.length) {
    const allowed = new Set(options.podNumbers);
    byPod = new Map(
      [...byPod.entries()].filter(([n]) => allowed.has(n)),
    );
  }
  const dryRun = options?.dryRun ?? false;

  const pods = await prisma.mentorshipPod.findMany({
    select: { id: true, name: true },
  });
  const podIdByName = new Map(pods.map((p) => [p.name, p.id]));

  const results: SyncPodMentorsPodResult[] = [];

  for (const [podNumber, mentors] of [...byPod.entries()].sort(
    (a, b) => a[0] - b[0],
  )) {
    const displayName = mentorshipPodDisplayNameForPodNumber(podNumber);
    if (!displayName) continue;
    const legacySlackName = mentorshipSlackChannelForPodNumber(podNumber);
    const podId =
      podIdByName.get(displayName) ??
      (legacySlackName ? podIdByName.get(legacySlackName) : undefined);
    if (!podId) continue;

    const mentorKeys = new Set(mentors.map((m) => m.userKey));
    const existing = await prisma.podMembership.findMany({
      where: { podId },
      select: { id: true, userKey: true, role: true },
    });

    let demoted = 0;
    let mentorsSet = 0;
    let addedMemberships = 0;

    if (!dryRun) {
      for (const m of existing) {
        if (m.role !== PodMemberRole.MENTOR) continue;
        if (mentorKeys.has(m.userKey)) continue;
        await prisma.podMembership.update({
          where: { id: m.id },
          data: { role: PodMemberRole.MENTEE },
        });
        demoted += 1;
      }

      for (const mentor of mentors) {
        const row = existing.find((m) => m.userKey === mentor.userKey);
        if (row?.role === PodMemberRole.MENTOR) {
          mentorsSet += 1;
          continue;
        }
        await prisma.podMembership.upsert({
          where: {
            podId_userKey: { podId, userKey: mentor.userKey },
          },
          create: {
            podId,
            userKey: mentor.userKey,
            role: PodMemberRole.MENTOR,
          },
          update: { role: PodMemberRole.MENTOR },
        });
        if (!row) addedMemberships += 1;
        mentorsSet += 1;
      }
    } else {
      demoted = existing.filter(
        (m) => m.role === PodMemberRole.MENTOR && !mentorKeys.has(m.userKey),
      ).length;
      mentorsSet = mentors.length;
      addedMemberships = mentors.filter(
        (m) => !existing.some((e) => e.userKey === m.userKey),
      ).length;
    }

    results.push({
      podNumber,
      podName: displayName,
      podId,
      mentorsSet,
      demoted,
      addedMemberships,
      mentorEmails: mentors.map((m) => m.email),
    });
  }

  let keysReconciled = 0;
  if (!dryRun && options?.reconcileKeys !== false && profiles.length > 0) {
    keysReconciled = await reconcilePodMembershipUserKeys(prisma, profiles);
  }

  return { dryRun, pods: results, keysReconciled };
}

export function loadPodMentorsFromDefaultPath(
  profiles: UserLookupProfile[],
  csvPath = defaultPodMentorsCsvPath(),
): Map<number, PodMentorRow[]> {
  const content = readFileSync(csvPath, "utf8");
  return groupPodMentorsByPod(parsePodMentorsCsv(content), profiles);
}
