import { lookupOffboardingReviewUsers } from "@/lib/offboarding-review-user-lookup";
import { searchOffboardingReviewUsersWithFleet } from "@/lib/offboarding-review";
import { searchFleetTeamProfiles } from "@/lib/fleet-profiles-lookup";
import type { CoreTeamApplicantLookupMatch } from "@/lib/core-team-applications-shared";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

function toLookupMatch(match: {
  userId: string;
  displayName: string;
  email: string | null;
  source?: "local" | "fleet";
}): CoreTeamApplicantLookupMatch {
  return {
    userId: match.userId,
    displayName: match.displayName,
    email: match.email,
    source: match.source ?? "local",
  };
}

export function searchCoreTeamApplicantUsers(query: string): CoreTeamApplicantLookupMatch[] {
  return lookupOffboardingReviewUsers(query, loadUserLookupProfiles()).map(toLookupMatch);
}

export async function searchCoreTeamApplicantUsersWithFleet(
  query: string,
  cookie: string,
): Promise<CoreTeamApplicantLookupMatch[]> {
  const matches = await searchOffboardingReviewUsersWithFleet(query, cookie);
  return matches.map(toLookupMatch);
}

export async function searchCoreTeamApplicantUsersFleetOnly(
  query: string,
  cookie: string,
): Promise<CoreTeamApplicantLookupMatch[]> {
  const fleetProfiles = await searchFleetTeamProfiles({ cookie, query });
  return fleetProfiles.map((profile) => ({
    userId: profile.userId,
    displayName: profile.fullName,
    email: profile.email,
    source: "fleet" as const,
  }));
}
