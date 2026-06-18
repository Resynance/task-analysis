import type { PrismaClient } from "@/generated/prisma/client";
import { fetchFleetExpertBasicInfo } from "@/lib/fleet-expert-basic-info";
import { fetchFleetProfilesByIds } from "@/lib/fleet-profiles-lookup";
import { appendOffboardingReviewAddedUser } from "@/lib/offboarding-review-added-users";
import { loadOffboardingReviewAddedUsers } from "@/lib/offboarding-review-added-users";
import { mergeOffboardingFleetProfileCache } from "@/lib/offboarding-review-fleet-profile-cache";
import {
  loadOffboardingReviewDashboard,
} from "@/lib/offboarding-review";
import {
  applyOffboardingFleetProfileIdentity,
  offboardingUserNeedsFleetProfileResolution,
  type OffboardingReviewPerson,
} from "@/lib/offboarding-review-shared";
import type { OffboardingReviewRoster } from "@/lib/offboarding-review-roster";

export function collectOffboardingUsersNeedingFleetProfileResolution(
  users: OffboardingReviewPerson[],
): OffboardingReviewPerson[] {
  return users.filter((user) => offboardingUserNeedsFleetProfileResolution(user));
}

export type OffboardingFleetProfileResolution = {
  userId: string;
  displayName: string;
  email: string | null;
};

export async function resolveOffboardingFleetProfiles(input: {
  prisma: PrismaClient;
  cookie: string;
  roster?: OffboardingReviewRoster;
  userIds?: string[];
}): Promise<{
  resolved: OffboardingFleetProfileResolution[];
  unresolvedUserIds: string[];
  users: OffboardingReviewPerson[];
}> {
  const roster = input.roster ?? "task_writers";
  const dashboard = await loadOffboardingReviewDashboard(input.prisma, { roster });

  const targetUsers =
    input.userIds && input.userIds.length > 0
      ? dashboard.users.filter((user) =>
          input.userIds!.some(
            (id) => id.trim().toLowerCase() === user.userId?.trim().toLowerCase(),
          ),
        )
      : collectOffboardingUsersNeedingFleetProfileResolution(dashboard.users);

  const userIds = [
    ...new Set(
      targetUsers
        .map((user) => user.userId?.trim().toLowerCase())
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  if (userIds.length === 0) {
    return { resolved: [], unresolvedUserIds: [], users: dashboard.users };
  }

  let profiles = await fetchFleetProfilesByIds({
    cookie: input.cookie,
    userIds,
  });
  const profileById = new Map(
    profiles.map((profile) => [profile.userId.toLowerCase(), profile] as const),
  );

  for (const userId of userIds) {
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

  await mergeOffboardingFleetProfileCache(profiles);

  const manualEntries = loadOffboardingReviewAddedUsers(roster);
  const manualIds = new Set(
    manualEntries.map((entry) => entry.userId.trim().toLowerCase()),
  );

  for (const userId of userIds) {
    const profile = profileById.get(userId);
    if (!profile || !manualIds.has(userId)) continue;
    const existing = manualEntries.find(
      (entry) => entry.userId.trim().toLowerCase() === userId,
    );
    const identity = applyOffboardingFleetProfileIdentity({
      userId,
      csvName: existing?.displayName ?? null,
      matchedDisplayName: existing?.displayName ?? null,
      csvEmail: existing?.email ?? null,
      fleetProfile: { fullName: profile.fullName, email: profile.email },
    });
    await appendOffboardingReviewAddedUser(
      {
        userId,
        displayName: identity.csvName ?? profile.fullName,
        email: identity.csvEmail ?? profile.email,
        notes: existing?.notes ?? null,
        relevantTaskIds: existing?.relevantTaskIds,
      },
      roster,
    );
  }

  const resolved: OffboardingFleetProfileResolution[] = profiles
    .filter((profile) => userIds.includes(profile.userId.toLowerCase()))
    .map((profile) => ({
      userId: profile.userId,
      displayName: profile.fullName,
      email: profile.email,
    }));
  const unresolvedUserIds = userIds.filter((userId) => !profileById.has(userId));
  const refreshed = await loadOffboardingReviewDashboard(input.prisma, { roster });

  return {
    resolved,
    unresolvedUserIds,
    users: refreshed.users,
  };
}
