import {
  formatAuthorContactLabel,
  isValidAuthorDisplayName,
} from "@/lib/author-display";
import {
  getCreatedByEmailFromExtra,
  getCreatedByIdFromExtra,
  getCreatedByNameFromExtra,
} from "@/lib/explore/creator-from-extra";
import {
  isTryoutsImportExtra,
  lookupTryoutsCsvAuthor,
} from "@/lib/tryouts-csv-author-lookup";
import type { UserLookupProfile } from "@/lib/users-lookup";

export { formatAuthorContactLabel, isValidAuthorDisplayName } from "@/lib/author-display";

export type AuthorContactInfo = {
  authorKey: string;
  userId: string | null;
  name: string | null;
  email: string | null;
  /** Primary line for tables: email preferred, then name, then id. */
  label: string;
};

export function buildUserProfileById(
  profiles: UserLookupProfile[],
): Map<string, UserLookupProfile> {
  const map = new Map<string, UserLookupProfile>();
  for (const profile of profiles) {
    map.set(profile.id.toLowerCase(), profile);
  }
  return map;
}

export function resolveAuthorContact(
  authorKey: string,
  extra: unknown,
  profileById: Map<string, UserLookupProfile>,
  options?: { rootDir?: string },
): AuthorContactInfo {
  if (authorKey === "unknown") {
    return {
      authorKey,
      userId: null,
      name: null,
      email: null,
      label: "Unknown author",
    };
  }

  const userId =
    authorKey.startsWith("id:") ? authorKey.slice(3) : getCreatedByIdFromExtra(extra);
  const profile = userId ? profileById.get(userId.toLowerCase()) : undefined;
  let email = profile?.email ?? getCreatedByEmailFromExtra(extra);
  let name = profile?.fullName ?? getCreatedByNameFromExtra(extra);
  if (!isValidAuthorDisplayName(name)) {
    name = null;
  }

  if (userId && isTryoutsImportExtra(extra)) {
    const csv = lookupTryoutsCsvAuthor(userId, options?.rootDir ?? process.cwd());
    if (csv) {
      if (!email?.includes("@") && csv.email) {
        email = csv.email;
      }
      if (!isValidAuthorDisplayName(name) && isValidAuthorDisplayName(csv.name)) {
        name = csv.name;
      }
    }
  }

  return {
    authorKey,
    userId: userId ?? null,
    name: name ?? null,
    email,
    label: formatAuthorContactLabel({ name, email, userId }),
  };
}
