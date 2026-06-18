import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { PodMemberRole } from "@/generated/prisma/enums";
import { buildPodMemberJoinLookup } from "@/lib/mentorship-pod-member-join";
import {
  buildMentorshipPodFleetSyncMembers,
  dedupeMentorshipFleetSyncTargets,
  type MentorshipFleetSyncTarget,
} from "@/lib/mentorship-pod-fleet-sync";
import {
  loadMentorshipNameByUserId,
} from "@/lib/mentorship-fleet-display-names";
import {
  buildUserDirectory,
  getDisplayNameForUserKey,
} from "@/lib/users-directory";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

export async function loadMentorshipProgramFleetSyncTargets(
  prisma: PrismaClient,
): Promise<MentorshipFleetSyncTarget[]> {
  const pods = await prisma.mentorshipPod.findMany({
    orderBy: { name: "asc" },
    include: {
      members: {
        orderBy: [{ role: "asc" }, { userKey: "asc" }],
      },
    },
  });

  if (pods.length === 0) return [];

  const memberKeys = pods.flatMap((pod) => pod.members.map((member) => member.userKey));
  const nameByUserId = await loadMentorshipNameByUserId(prisma, { userKeys: memberKeys });
  const directory = await buildUserDirectory(prisma, nameByUserId);
  const profiles = loadUserLookupProfiles();
  const lookup = buildPodMemberJoinLookup({ directory, profiles });

  const withPodName: Array<{
    userKey: string;
    displayName: string;
    role: "MENTOR" | "MENTEE";
    podName: string;
  }> = [];

  for (const pod of pods) {
    for (const member of pod.members) {
      withPodName.push({
        userKey: member.userKey,
        displayName: getDisplayNameForUserKey(member.userKey, nameByUserId),
        role: member.role === PodMemberRole.MENTOR ? "MENTOR" : "MENTEE",
        podName: pod.name,
      });
    }
  }

  const resolved = buildMentorshipPodFleetSyncMembers(
    withPodName.map(({ userKey, displayName, role }) => ({
      userKey,
      displayName,
      role,
    })),
    { directory, profiles, lookup },
  );

  return dedupeMentorshipFleetSyncTargets(
    resolved.map((member, index) => ({
      ...member,
      podName: withPodName[index]?.podName,
    })),
  );
}
