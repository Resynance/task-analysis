import "server-only";

import { daysSinceJoin } from "@/lib/new-users-report-types";
import {
  type PodMemberJoinBucket,
  type PodMemberJoinMeta,
} from "@/lib/mentorship-pod-member-join-ui";
import {
  encodeUserKeyForPath,
  parseUserKeyFromParam,
  type UserDirectoryEntry,
} from "@/lib/users-directory-keys";
import type { UserLookupProfile } from "@/lib/users-lookup";
import {
  loadUsersWithJoinDatesExport,
  usersWithJoinDatesByEmail,
  type UsersWithJoinDatesExport,
  type UsersWithJoinDatesMember,
} from "@/lib/users-with-join-dates-export";

export type { PodMemberJoinBucket, PodMemberJoinMeta } from "@/lib/mentorship-pod-member-join-ui";
export {
  groupPodMembersByJoinBucket,
  POD_MEMBER_JOIN_GROUPS,
} from "@/lib/mentorship-pod-member-join-ui";

const DAY_MS = 24 * 60 * 60 * 1000;

export function classifyPodMemberJoinBucket(
  dateJoinedIso: string | null,
  now: Date,
): PodMemberJoinBucket {
  if (!dateJoinedIso) return "unknown";
  const joined = Date.parse(dateJoinedIso);
  if (!Number.isFinite(joined)) return "unknown";
  const ageMs = now.getTime() - joined;
  if (ageMs < 0) return "unknown";
  if (ageMs < 7 * DAY_MS) return "last_7_days";
  if (ageMs < 14 * DAY_MS) return "last_8_to_14_days";
  return "earlier";
}

export function resolvePodMemberJoinMeta(
  userKey: string,
  lookup: PodMemberJoinLookup,
  now: Date = new Date(),
): PodMemberJoinMeta {
  const member = resolveFleetMemberForPodUserKey(userKey, lookup);
  const dateJoinedIso = member?.dateJoinedIso ?? null;
  const dateJoinedLabel = member?.dateJoinedLabel ?? null;
  return {
    joinBucket: classifyPodMemberJoinBucket(dateJoinedIso, now),
    dateJoinedIso,
    dateJoinedLabel,
    daysSinceJoin: daysSinceJoin(dateJoinedIso, now),
  };
}

export type PodMemberJoinLookup = {
  fleetExport: UsersWithJoinDatesExport;
  fleetByEmail: Map<string, UsersWithJoinDatesMember>;
  fleetById: Map<string, UsersWithJoinDatesMember>;
  directoryByKey: Map<string, UserDirectoryEntry>;
  profilesById: Map<string, UserLookupProfile>;
};

export function buildPodMemberJoinLookup(input?: {
  directory?: UserDirectoryEntry[];
  profiles?: UserLookupProfile[];
  fleetExport?: UsersWithJoinDatesExport;
}): PodMemberJoinLookup {
  const fleetExport = input?.fleetExport ?? loadUsersWithJoinDatesExport();
  const fleetByEmail = usersWithJoinDatesByEmail(fleetExport);
  const fleetById = new Map<string, UsersWithJoinDatesMember>();
  for (const member of fleetExport.members) {
    fleetById.set(member.id.toLowerCase(), member);
  }

  const directoryByKey = new Map<string, UserDirectoryEntry>();
  for (const entry of input?.directory ?? []) {
    directoryByKey.set(entry.key.toLowerCase(), entry);
  }

  const profilesById = new Map<string, UserLookupProfile>();
  for (const profile of input?.profiles ?? []) {
    profilesById.set(profile.id.toLowerCase(), profile);
  }

  return {
    fleetExport,
    fleetByEmail,
    fleetById,
    directoryByKey,
    profilesById,
  };
}

/** Fleet join-export row for a pod member user key, when resolvable. */
export function resolveFleetMemberForPodUserKey(
  userKey: string,
  lookup: PodMemberJoinLookup,
): UsersWithJoinDatesMember | null {
  const email = emailForUserKey(userKey, lookup);
  if (email) {
    const byEmail = lookup.fleetByEmail.get(email);
    if (byEmail) return byEmail;
  }

  const parsed = parseUserKeyFromParam(encodeUserKeyForPath(userKey));
  if (parsed?.kind === "id") {
    return lookup.fleetById.get(parsed.value.toLowerCase()) ?? null;
  }

  return null;
}

function emailForUserKey(
  userKey: string,
  lookup: PodMemberJoinLookup,
): string | null {
  const parsed = parseUserKeyFromParam(encodeUserKeyForPath(userKey));
  if (!parsed || parsed.kind === "unknown") return null;

  if (parsed.kind === "email") {
    return parsed.value.toLowerCase();
  }

  if (parsed.kind === "id") {
    const fleet = lookup.fleetById.get(parsed.value.toLowerCase());
    if (fleet?.email) return fleet.email.toLowerCase();
    const profile = lookup.profilesById.get(parsed.value.toLowerCase());
    return profile?.email?.toLowerCase() ?? null;
  }

  const entry = lookup.directoryByKey.get(userKey.toLowerCase());
  return entry?.contactEmail?.toLowerCase() ?? null;
}

export function enrichPodMemberCardsWithJoinDates<
  T extends {
    membershipId: string;
    userKey: string;
    displayName: string;
    role: "MENTOR" | "MENTEE";
  },
>(
  members: T[],
  options?: {
    now?: Date;
    directory?: UserDirectoryEntry[];
    profiles?: UserLookupProfile[];
    fleetExport?: UsersWithJoinDatesExport;
  },
): Array<T & PodMemberJoinMeta> {
  const lookup = buildPodMemberJoinLookup(options);
  const now = options?.now ?? new Date();
  return members.map((member) => ({
    ...member,
    ...resolvePodMemberJoinMeta(member.userKey, lookup, now),
  }));
}
