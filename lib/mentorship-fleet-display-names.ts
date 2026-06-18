import type { PrismaClient } from "@/generated/prisma/client";
import {
  buildDiscardedWritersDisplayNames,
  userIdsNeedingDisplayNameLookup,
} from "@/lib/discarded-writers-display-names";
import { getMentorshipSettings } from "@/lib/mentorship-settings";
import { buildEnrichedUserDisplayNames } from "@/lib/users-directory";
import { loadUserDisplayNames } from "@/lib/users-lookup";
import { fleetProfileCacheToDisplayNameByUserId } from "@/lib/offboarding-review-fleet-profile-cache";
import { mergeDisplayNameByUserId } from "@/lib/display-name-by-user-id";

const FLEET_USER_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function fleetUserIdsFromPodMemberKeys(userKeys: string[]): string[] {
  return [
    ...new Set(
      userKeys
        .map((key) => {
          const normalized = key.trim().toLowerCase();
          if (!normalized.startsWith("id:")) return null;
          const id = normalized.slice(3);
          return FLEET_USER_ID_RE.test(id) ? id : null;
        })
        .filter((id): id is string => Boolean(id)),
    ),
  ];
}

export function podMemberKeysNeedingFleetDisplayNameResolution(
  userKeys: string[],
  nameByUserId: Map<string, string>,
): string[] {
  const ids = fleetUserIdsFromPodMemberKeys(userKeys);
  const unresolvedIds = userIdsNeedingDisplayNameLookup(ids, nameByUserId);
  const unresolvedSet = new Set(unresolvedIds);
  return userKeys.filter((key) => {
    const normalized = key.trim().toLowerCase();
    if (!normalized.startsWith("id:")) return false;
    return unresolvedSet.has(normalized.slice(3));
  });
}

export async function loadAllMentorshipMemberUserKeys(
  prisma: PrismaClient,
): Promise<string[]> {
  const rows = await prisma.podMembership.findMany({
    select: { userKey: true },
  });
  return [...new Set(rows.map((row) => row.userKey))];
}

/** Fleet export + cache + optional live Fleet lookup for mentorship member ids. */
export async function buildMentorshipEnrichedDisplayNames(
  prisma: PrismaClient,
  input?: {
    userKeys?: string[];
    cookie?: string | null;
    autoResolveFleetDisplayNames?: boolean;
  },
): Promise<Map<string, string>> {
  const userKeys =
    input?.userKeys ?? (await loadAllMentorshipMemberUserKeys(prisma));
  const userIds = fleetUserIdsFromPodMemberKeys(userKeys);
  const base = await buildEnrichedUserDisplayNames(prisma, loadUserDisplayNames());

  const autoResolve =
    input?.autoResolveFleetDisplayNames ??
    (await getMentorshipSettings(prisma)).autoResolveFleetDisplayNames;

  return buildDiscardedWritersDisplayNames(prisma, {
    userIds,
    base,
    cookie: autoResolve ? (input?.cookie ?? null) : null,
  });
}

export async function loadMentorshipNameByUserId(
  prisma: PrismaClient,
  input?: {
    userKeys?: string[];
    cookie?: string | null;
  },
): Promise<Map<string, string>> {
  return buildMentorshipEnrichedDisplayNames(prisma, input);
}

export function countMentorshipMembersNeedingFleetDisplayNameResolution(input: {
  userKeys: string[];
  nameByUserId: Map<string, string>;
}): number {
  return podMemberKeysNeedingFleetDisplayNameResolution(
    input.userKeys,
    input.nameByUserId,
  ).length;
}

export function mentorshipDisplayNamePreviewWithoutFleetResolve(
  prisma: PrismaClient,
  userKeys: string[],
): Promise<{
  nameByUserId: Map<string, string>;
  needingResolutionCount: number;
}> {
  return buildEnrichedUserDisplayNames(prisma, loadUserDisplayNames()).then(
    (base) => {
      const nameByUserId = mergeDisplayNameByUserId(
        base,
        fleetProfileCacheToDisplayNameByUserId(),
      );
      return {
        nameByUserId,
        needingResolutionCount: countMentorshipMembersNeedingFleetDisplayNameResolution({
          userKeys,
          nameByUserId,
        }),
      };
    },
  );
}
