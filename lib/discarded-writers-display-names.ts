import type { PrismaClient } from "@/generated/prisma/client";
import { isValidAuthorDisplayName } from "@/lib/author-display";
import { mergeDisplayNameByUserId } from "@/lib/display-name-by-user-id";
import { getCreatedByIdFromExtra } from "@/lib/explore/creator-from-extra";
import { fetchFleetProfilesByIds } from "@/lib/fleet-profiles-lookup";
import {
  discardedWritersProjectMatchesFilter,
} from "@/lib/discarded-task-writers-report";
import { fetchPromptLibraryMeta } from "@/lib/prompt-library-page";
import {
  fleetProfileCacheToDisplayNameByUserId,
  mergeOffboardingFleetProfileCache,
} from "@/lib/offboarding-review-fleet-profile-cache";
import type { ProjectFilter } from "@/lib/task-project";
import { buildEnrichedUserDisplayNames } from "@/lib/users-directory";
import { loadUserDisplayNames } from "@/lib/users-lookup";

const FLEET_USER_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function userIdsNeedingDisplayNameLookup(
  userIds: string[],
  nameByUserId: Map<string, string>,
): string[] {
  return [
    ...new Set(
      userIds
        .map((id) => id.trim().toLowerCase())
        .filter((id) => FLEET_USER_ID_RE.test(id))
        .filter((id) => !isValidAuthorDisplayName(nameByUserId.get(id))),
    ),
  ];
}

export function fleetProfilesToDisplayNameByUserId(
  profiles: Array<{ userId: string; fullName: string }>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const profile of profiles) {
    const userId = profile.userId.trim().toLowerCase();
    if (!userId || !isValidAuthorDisplayName(profile.fullName)) continue;
    out.set(userId, profile.fullName.trim());
  }
  return out;
}

export async function buildDiscardedWritersDisplayNames(
  prisma: PrismaClient,
  input: {
    userIds: string[];
    base?: Map<string, string>;
    cookie?: string | null;
  },
): Promise<Map<string, string>> {
  let names = mergeDisplayNameByUserId(
    input.base ??
      (await buildEnrichedUserDisplayNames(prisma, loadUserDisplayNames())),
    fleetProfileCacheToDisplayNameByUserId(),
  );

  const missing = userIdsNeedingDisplayNameLookup(input.userIds, names);
  const cookie = input.cookie?.trim();
  if (!cookie || missing.length === 0) return names;

  const profiles = await fetchFleetProfilesByIds({
    cookie,
    userIds: missing,
  });
  if (profiles.length > 0) {
    await mergeOffboardingFleetProfileCache(profiles);
    names = mergeDisplayNameByUserId(
      names,
      fleetProfilesToDisplayNameByUserId(profiles),
    );
  }

  return names;
}

export async function buildDiscardedWritersDisplayNamesForProject(
  prisma: PrismaClient,
  projectFilter: ProjectFilter,
  options?: { cookie?: string | null },
): Promise<Map<string, string>> {
  const promptMeta = await fetchPromptLibraryMeta(prisma);
  const userIds = [
    ...new Set(
      promptMeta
        .filter((row) => discardedWritersProjectMatchesFilter(row, projectFilter))
        .map((row) => getCreatedByIdFromExtra(row.extra))
        .filter((id): id is string => Boolean(id?.trim())),
    ),
  ];

  return buildDiscardedWritersDisplayNames(prisma, {
    userIds,
    cookie: options?.cookie ?? null,
  });
}
