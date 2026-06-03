/** Client-safe join-date bucket labels and grouping (no fs / Prisma). */

export type PodMemberJoinBucket =
  | "last_7_days"
  | "last_8_to_14_days"
  | "earlier"
  | "unknown";

export type PodMemberJoinMeta = {
  joinBucket: PodMemberJoinBucket;
  dateJoinedIso: string | null;
  dateJoinedLabel: string | null;
  daysSinceJoin: number | null;
};

export type PodMemberJoinGroup = {
  bucket: PodMemberJoinBucket;
  title: string;
  description: string;
};

export const POD_MEMBER_JOIN_GROUPS: PodMemberJoinGroup[] = [
  {
    bucket: "last_7_days",
    title: "Joined in the last 7 days",
    description: "Newest writers — prioritize onboarding check-ins.",
  },
  {
    bucket: "last_8_to_14_days",
    title: "Joined 8–14 days ago",
    description: "Still ramping — watch task volume and QA patterns.",
  },
  {
    bucket: "earlier",
    title: "Joined more than 14 days ago",
    description: "Established on the team.",
  },
  {
    bucket: "unknown",
    title: "Join date unknown",
    description: "No match in the Fleet join-date export for this member key.",
  },
];

export function groupPodMembersByJoinBucket<
  T extends { joinBucket: PodMemberJoinBucket },
>(members: T[]): Map<PodMemberJoinBucket, T[]> {
  const map = new Map<PodMemberJoinBucket, T[]>();
  for (const group of POD_MEMBER_JOIN_GROUPS) {
    map.set(group.bucket, []);
  }
  for (const member of members) {
    const list = map.get(member.joinBucket) ?? [];
    list.push(member);
    map.set(member.joinBucket, list);
  }
  return map;
}
