import type { PrismaClient } from "@/generated/prisma/client";
import type { UserLookupProfile } from "@/lib/users-lookup";
import { loadUsersWithJoinDatesExport } from "@/lib/users-with-join-dates-export";
import {
  normalizeCanonicalUserKeyString,
  parseUserKeyFromParam,
} from "@/lib/users-directory-keys";

export function resolveFleetUserIdByEmail(
  email: string,
  profiles: UserLookupProfile[],
): string | null {
  const normalized = email.trim().toLowerCase();
  return profiles.find((p) => p.email?.toLowerCase() === normalized)?.id ?? null;
}

export function emailForJoinExportUserId(
  userId: string,
  joinMembers = loadUsersWithJoinDatesExport().members,
): string | null {
  const needle = userId.trim().toLowerCase();
  return joinMembers.find((m) => m.id.toLowerCase() === needle)?.email ?? null;
}

/** Best canonical user key for pod membership and metrics matching. */
export function resolvePodMemberUserKey(
  email: string,
  profiles: UserLookupProfile[],
): string {
  const normalized = email.trim().toLowerCase();
  const realId = resolveFleetUserIdByEmail(normalized, profiles);
  if (realId) return `id:${realId.toLowerCase()}`;

  const joinMember = loadUsersWithJoinDatesExport().members.find(
    (m) => m.email === normalized,
  );
  if (joinMember?.id) return `id:${joinMember.id.toLowerCase()}`;

  return `email:${normalized}`;
}

/**
 * Expand a pod member key to all author match keys, including real Fleet ids when
 * membership still uses a spreadsheet stub id from roster sync.
 */
export function menteeAuthorMatchKeys(
  rawKey: string,
  profiles: UserLookupProfile[],
): Set<string> {
  const mk = normalizeCanonicalUserKeyString(rawKey);
  const keys = new Set<string>([mk]);
  const parsed = parseUserKeyFromParam(encodeURIComponent(mk));

  if (parsed?.kind === "email") {
    const email = parsed.value.toLowerCase();
    keys.add(`email:${email}`);
    const fleetId = resolveFleetUserIdByEmail(email, profiles);
    if (fleetId) keys.add(`id:${fleetId.toLowerCase()}`);
    return keys;
  }

  if (parsed?.kind === "id") {
    const id = parsed.value.toLowerCase();
    keys.add(`id:${id}`);
    const profile = profiles.find((p) => p.id.toLowerCase() === id);
    if (profile?.email) {
      keys.add(`email:${profile.email.toLowerCase()}`);
      return keys;
    }

    const email = emailForJoinExportUserId(id);
    if (email) {
      keys.add(`email:${email}`);
      const fleetId = resolveFleetUserIdByEmail(email, profiles);
      if (fleetId) keys.add(`id:${fleetId.toLowerCase()}`);
    }
    return keys;
  }

  if (parsed?.kind === "name") {
    keys.add(`name:${parsed.value.toLowerCase()}`);
  }
  return keys;
}

export async function reconcilePodMembershipUserKeys(
  prisma: PrismaClient,
  profiles: UserLookupProfile[],
): Promise<number> {
  const memberships = await prisma.podMembership.findMany({
    select: { id: true, podId: true, userKey: true },
  });
  let updated = 0;

  for (const membership of memberships) {
    const parsed = parseUserKeyFromParam(
      encodeURIComponent(normalizeCanonicalUserKeyString(membership.userKey)),
    );
    const email =
      parsed?.kind === "email"
        ? parsed.value
        : parsed?.kind === "id"
          ? emailForJoinExportUserId(parsed.value)
          : null;
    if (!email) continue;

    const resolved = resolvePodMemberUserKey(email, profiles);
    const current = normalizeCanonicalUserKeyString(membership.userKey);
    if (resolved === current) continue;

    const duplicate = await prisma.podMembership.findUnique({
      where: { podId_userKey: { podId: membership.podId, userKey: resolved } },
      select: { id: true },
    });
    if (duplicate && duplicate.id !== membership.id) {
      await prisma.podMembership.delete({ where: { id: membership.id } });
    } else {
      await prisma.podMembership.update({
        where: { id: membership.id },
        data: { userKey: resolved },
      });
    }
    updated += 1;
  }

  return updated;
}
