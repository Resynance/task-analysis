import type { PrismaClient } from "@/generated/prisma/client";
import { fetchFleetExpertBasicInfo } from "@/lib/fleet-expert-basic-info";
import { fetchFleetProfilesByIds } from "@/lib/fleet-profiles-lookup";
import {
  buildDiscardedWritersDisplayNames,
  userIdsNeedingDisplayNameLookup,
} from "@/lib/discarded-writers-display-names";
import { mergeDisplayNameByUserId } from "@/lib/display-name-by-user-id";
import { fleetProfileCacheToDisplayNameByUserId } from "@/lib/offboarding-review-fleet-profile-cache";
import {
  buildMentorshipEnrichedDisplayNames,
  fleetUserIdsFromPodMemberKeys,
  loadAllMentorshipMemberUserKeys,
} from "@/lib/mentorship-fleet-display-names";
import { mergeOffboardingFleetProfileCache } from "@/lib/offboarding-review-fleet-profile-cache";
import { buildEnrichedUserDisplayNames } from "@/lib/users-directory";
import { loadUserDisplayNames } from "@/lib/users-lookup";

export type MentorshipFleetProfileResolution = {
  userId: string;
  displayName: string;
  email: string | null;
};

export async function resolveMentorshipFleetProfiles(input: {
  prisma: PrismaClient;
  cookie: string;
  userIds?: string[];
}): Promise<{
  resolved: MentorshipFleetProfileResolution[];
  unresolvedUserIds: string[];
}> {
  const memberKeys = await loadAllMentorshipMemberUserKeys(input.prisma);
  const targetUserIds =
    input.userIds && input.userIds.length > 0
      ? [...new Set(input.userIds.map((id) => id.trim().toLowerCase()))]
      : fleetUserIdsFromPodMemberKeys(memberKeys);

  if (targetUserIds.length === 0) {
    return { resolved: [], unresolvedUserIds: [] };
  }

  const base = mergeDisplayNameByUserId(
    await buildEnrichedUserDisplayNames(input.prisma, loadUserDisplayNames()),
    fleetProfileCacheToDisplayNameByUserId(),
  );
  const missing = userIdsNeedingDisplayNameLookup(targetUserIds, base);
  if (missing.length === 0) {
    return { resolved: [], unresolvedUserIds: [] };
  }

  let profiles = await fetchFleetProfilesByIds({
    cookie: input.cookie,
    userIds: missing,
  });
  const profileById = new Map(
    profiles.map((profile) => [profile.userId.toLowerCase(), profile] as const),
  );

  for (const userId of missing) {
    if (profileById.has(userId)) continue;
    try {
      const profile = await fetchFleetExpertBasicInfo({
        cookie: input.cookie,
        userId,
      });
      profiles = [...profiles, profile];
      profileById.set(profile.userId.toLowerCase(), profile);
    } catch {
      /* try remaining ids individually */
    }
  }

  if (profiles.length > 0) {
    await mergeOffboardingFleetProfileCache(profiles);
  }

  const resolved: MentorshipFleetProfileResolution[] = profiles
    .filter((profile) => missing.includes(profile.userId.toLowerCase()))
    .map((profile) => ({
      userId: profile.userId,
      displayName: profile.fullName,
      email: profile.email,
    }));
  const unresolvedUserIds = missing.filter((userId) => !profileById.has(userId));

  return { resolved, unresolvedUserIds };
}
