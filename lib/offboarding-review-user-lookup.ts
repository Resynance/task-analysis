import type { OffboardingReviewUserLookupMatch } from "@/lib/offboarding-review-shared";
import type { UserLookupProfile } from "@/lib/users-lookup";

export type { OffboardingReviewUserLookupMatch };

function matchScore(query: string, profile: UserLookupProfile): number {
  const email = profile.email?.trim().toLowerCase() ?? "";
  const name = profile.fullName.trim().toLowerCase();
  const id = profile.id.trim().toLowerCase();
  if (email === query || name === query || id === query) return 100;
  if (email.startsWith(query) || name.startsWith(query)) return 85;
  if (email.includes(query) || name.includes(query) || id.includes(query)) return 60;
  return 0;
}

export function lookupOffboardingReviewUsers(
  query: string,
  profiles: UserLookupProfile[],
  limit = 15,
): OffboardingReviewUserLookupMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const ranked = profiles
    .map((profile) => ({ profile, score: matchScore(q, profile) }))
    .filter((row) => row.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.profile.fullName.localeCompare(b.profile.fullName) ||
        a.profile.id.localeCompare(b.profile.id),
    )
    .slice(0, limit);

  return ranked.map(({ profile }) => ({
    userId: profile.id,
    displayName: profile.fullName,
    email: profile.email,
    source: "local" as const,
  }));
}

export function resolveOffboardingReviewUserQuery(
  query: string,
  profiles: UserLookupProfile[],
): OffboardingReviewUserLookupMatch | null {
  const matches = lookupOffboardingReviewUsers(query, profiles, 20);
  if (matches.length === 0) return null;

  const q = query.trim().toLowerCase();
  const exact = matches.filter((match) => {
    const email = match.email?.toLowerCase() ?? "";
    const name = match.displayName.toLowerCase();
    const id = match.userId.toLowerCase();
    return email === q || name === q || id === q;
  });
  if (exact.length === 1) return exact[0]!;
  if (matches.length === 1) return matches[0]!;
  return null;
}
