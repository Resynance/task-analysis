import "server-only";

import type { FleetExpertBasicInfo } from "@/lib/fleet-expert-basic-info";
import { fetchFleetExpertBasicInfo } from "@/lib/fleet-expert-basic-info";
import {
  fetchFleetProfilesByIds,
  searchFleetTeamProfiles,
} from "@/lib/fleet-profiles-lookup";
import { mergeOffboardingFleetProfileCache } from "@/lib/offboarding-review-fleet-profile-cache";
import type { UserLookupProfile } from "@/lib/users-lookup";

function fleetProfileToUserLookup(profile: FleetExpertBasicInfo): UserLookupProfile {
  return {
    id: profile.userId,
    fullName: profile.fullName,
    email: profile.email,
  };
}

async function cacheFleetProfiles(profiles: FleetExpertBasicInfo[]): Promise<void> {
  if (profiles.length === 0) return;
  try {
    await mergeOffboardingFleetProfileCache(profiles);
  } catch {
    // Best-effort cache for dashboard display.
  }
}

/** Resolve a local identity record from Fleet when the user is missing from users.json. */
export async function resolveUserLookupProfileFromFleet(input: {
  cookie: string;
  userId?: string | null;
  email?: string | null;
}): Promise<UserLookupProfile | null> {
  const cookie = input.cookie.trim();
  if (!cookie) return null;

  const userId = input.userId?.trim().toLowerCase();
  const email = input.email?.trim().toLowerCase();

  if (userId) {
    try {
      const profiles = await fetchFleetProfilesByIds({ cookie, userIds: [userId] });
      const match = profiles.find((profile) => profile.userId.toLowerCase() === userId);
      if (match) {
        await cacheFleetProfiles([match]);
        return fleetProfileToUserLookup(match);
      }
    } catch {
      // Fall through to expert basic info.
    }

    try {
      const profile = await fetchFleetExpertBasicInfo({ cookie, userId });
      await cacheFleetProfiles([profile]);
      return fleetProfileToUserLookup(profile);
    } catch {
      // Fall through to email search.
    }
  }

  if (email) {
    try {
      const matches = await searchFleetTeamProfiles({ cookie, query: email, limit: 8 });
      const exact = matches.find((match) => match.email?.trim().toLowerCase() === email);
      const match = exact ?? matches[0];
      if (match) {
        await cacheFleetProfiles([match]);
        return fleetProfileToUserLookup(match);
      }
    } catch {
      return null;
    }
  }

  return null;
}

export async function enrichUserLookupMapsFromFleet(input: {
  cookie: string;
  userIds: string[];
  profileById: Map<string, UserLookupProfile>;
  profileByEmail: Map<string, UserLookupProfile>;
}): Promise<{
  profileById: Map<string, UserLookupProfile>;
  profileByEmail: Map<string, UserLookupProfile>;
}> {
  const profileById = new Map(input.profileById);
  const profileByEmail = new Map(input.profileByEmail);
  const missingIds = [
    ...new Set(
      input.userIds
        .map((id) => id.trim().toLowerCase())
        .filter((id) => id && !profileById.has(id)),
    ),
  ];
  if (missingIds.length === 0) {
    return { profileById, profileByEmail };
  }

  try {
    const profiles = await fetchFleetProfilesByIds({
      cookie: input.cookie,
      userIds: missingIds,
    });
    await cacheFleetProfiles(profiles);
    for (const fleetProfile of profiles) {
      const profile = fleetProfileToUserLookup(fleetProfile);
      profileById.set(profile.id.toLowerCase(), profile);
      if (profile.email) {
        profileByEmail.set(profile.email.toLowerCase(), profile);
      }
    }
  } catch {
    // Caller may still resolve individual users.
  }

  return { profileById, profileByEmail };
}

export const FLEET_RESOLVED_OFFBOARDING_IMPORT_NOTE_SUFFIX =
  " Profile resolved from Fleet (not in users.json).";
