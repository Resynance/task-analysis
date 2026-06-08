import {
  buildPodMemberJoinLookup,
  resolveFleetMemberForPodUserKey,
  type PodMemberJoinLookup,
} from "@/lib/mentorship-pod-member-join";
import { resolveFleetUserIdByEmail } from "@/lib/mentorship-user-key-resolve";
import {
  encodeUserKeyForPath,
  parseUserKeyFromParam,
  type UserDirectoryEntry,
} from "@/lib/users-directory-keys";
import type { UserLookupProfile } from "@/lib/users-lookup";

export type MentorshipPodFleetSyncMember = {
  userKey: string;
  displayName: string;
  role: "MENTOR" | "MENTEE";
  fleetUserId: string | null;
  fleetEmail: string | null;
};

export type MentorshipFleetSyncTarget = MentorshipPodFleetSyncMember & {
  /** Stable key for progress tracking (fleet user id or user key). */
  syncKey: string;
  podNames: string[];
};

function emailForPodMemberUserKey(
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

  return lookup.directoryByKey.get(userKey.toLowerCase())?.contactEmail?.toLowerCase() ?? null;
}

export function resolveMentorshipPodFleetSyncMember(
  member: {
    userKey: string;
    displayName: string;
    role: "MENTOR" | "MENTEE";
  },
  lookup: PodMemberJoinLookup,
  profiles: UserLookupProfile[],
): MentorshipPodFleetSyncMember {
  const fleet = resolveFleetMemberForPodUserKey(member.userKey, lookup);
  if (fleet) {
    return {
      ...member,
      fleetUserId: fleet.id,
      fleetEmail: fleet.email,
    };
  }

  const parsed = parseUserKeyFromParam(encodeUserKeyForPath(member.userKey));
  if (parsed?.kind === "id") {
    return {
      ...member,
      fleetUserId: parsed.value,
      fleetEmail: emailForPodMemberUserKey(member.userKey, lookup),
    };
  }

  const email =
    parsed?.kind === "email"
      ? parsed.value.toLowerCase()
      : emailForPodMemberUserKey(member.userKey, lookup);
  const fleetUserId = email ? resolveFleetUserIdByEmail(email, profiles) : null;

  return {
    ...member,
    fleetUserId,
    fleetEmail: email,
  };
}

export function buildMentorshipPodFleetSyncMembers(
  members: Array<{
    userKey: string;
    displayName: string;
    role: "MENTOR" | "MENTEE";
  }>,
  options?: {
    directory?: UserDirectoryEntry[];
    profiles?: UserLookupProfile[];
    lookup?: PodMemberJoinLookup;
  },
): MentorshipPodFleetSyncMember[] {
  const lookup =
    options?.lookup ??
    buildPodMemberJoinLookup({
      directory: options?.directory,
      profiles: options?.profiles,
    });
  const profiles = options?.profiles ?? [...lookup.profilesById.values()];
  return members.map((member) =>
    resolveMentorshipPodFleetSyncMember(member, lookup, profiles),
  );
}

function fleetSyncDedupeKey(member: MentorshipPodFleetSyncMember): string {
  if (member.fleetUserId) return `id:${member.fleetUserId.toLowerCase()}`;
  return member.userKey.toLowerCase();
}

/** Merge duplicate members (e.g. cross-pod staff) into one sync target per person. */
export function dedupeMentorshipFleetSyncTargets(
  members: Array<MentorshipPodFleetSyncMember & { podName?: string }>,
): MentorshipFleetSyncTarget[] {
  const byKey = new Map<string, MentorshipFleetSyncTarget>();

  for (const member of members) {
    const syncKey = fleetSyncDedupeKey(member);
    const podName = member.podName?.trim();
    const existing = byKey.get(syncKey);
    if (!existing) {
      byKey.set(syncKey, {
        userKey: member.userKey,
        displayName: member.displayName,
        role: member.role,
        fleetUserId: member.fleetUserId,
        fleetEmail: member.fleetEmail,
        syncKey,
        podNames: podName ? [podName] : [],
      });
      continue;
    }

    if (podName && !existing.podNames.includes(podName)) {
      existing.podNames.push(podName);
    }
    if (!existing.fleetUserId && member.fleetUserId) {
      existing.fleetUserId = member.fleetUserId;
      existing.fleetEmail = member.fleetEmail ?? existing.fleetEmail;
    }
  }

  return [...byKey.values()].sort((a, b) =>
    a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }),
  );
}

export function toFleetSyncTargetForPod(
  member: MentorshipPodFleetSyncMember,
  podName: string,
): MentorshipFleetSyncTarget {
  return dedupeMentorshipFleetSyncTargets([{ ...member, podName }])[0]!;
}
