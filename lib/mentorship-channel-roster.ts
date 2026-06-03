import { readFileSync } from "node:fs";
import path from "node:path";
import type { MentoringChannelMemberRow } from "@/lib/slackdump-mentoring-export";
import { menteeAuthorMatchKeys } from "@/lib/mentorship-user-key-resolve";
import {
  parseMentoringChannelMembersCsv,
  resolveUserKeyForSlackMember,
} from "@/lib/mentorship-slack-import";
import type { UserLookupProfile } from "@/lib/users-lookup";
import {
  normalizeCanonicalUserKeyString,
  type UserDirectoryEntry,
} from "@/lib/users-directory-keys";

const DEFAULT_CSV_RELATIVE = path.join(
  "mentorship",
  "mentoring_channel_members.csv",
);

export function defaultMentoringChannelMembersCsvPath(
  projectRoot = process.cwd(),
): string {
  return path.join(projectRoot, DEFAULT_CSV_RELATIVE);
}

export function loadMentoringChannelMembersCsv(
  csvPath = defaultMentoringChannelMembersCsvPath(),
): MentoringChannelMemberRow[] {
  return parseMentoringChannelMembersCsv(readFileSync(csvPath, "utf8"));
}

export function filterChannelMemberRows(
  rows: MentoringChannelMemberRow[],
  channel: { channelId?: string; channelName?: string },
): MentoringChannelMemberRow[] {
  const id = channel.channelId?.trim();
  const name = channel.channelName?.trim().toLowerCase();
  return rows.filter((r) => {
    if (id && r.channelId === id) return true;
    if (name && r.channelName.trim().toLowerCase() === name) return true;
    return false;
  });
}

/** Slack user id → email, merging sqlite profile emails with CSV export emails. */
export function buildSlackEmailLookup(
  channelRosterUserIds: string[],
  sqliteEmailsByUser: Map<string, string>,
  channelRows: MentoringChannelMemberRow[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const slackId of channelRosterUserIds) {
    const fromSqlite = sqliteEmailsByUser.get(slackId.toUpperCase());
    if (fromSqlite) map.set(slackId.toUpperCase(), fromSqlite);
  }
  for (const row of channelRows) {
    const slackId = row.userId.trim().toUpperCase();
    const email = row.email?.trim().toLowerCase();
    if (email) map.set(slackId, email);
  }
  return map;
}

export function collectEmailsForPodMemberKeys(
  userKeys: string[],
  profiles: UserLookupProfile[],
): Set<string> {
  const emails = new Set<string>();
  for (const key of userKeys) {
    for (const mk of menteeAuthorMatchKeys(key, profiles)) {
      if (mk.startsWith("email:")) {
        emails.add(mk.slice("email:".length).toLowerCase());
      }
    }
  }
  return emails;
}

/** Fleet / join-export display names for mentor keys (used to match Slack CSV real names). */
export function collectDisplayNamesForPodMemberKeys(
  userKeys: string[],
  profiles: UserLookupProfile[],
): Set<string> {
  const names = new Set<string>();
  for (const key of userKeys) {
    for (const mk of menteeAuthorMatchKeys(key, profiles)) {
      if (mk.startsWith("id:")) {
        const id = mk.slice("id:".length).toLowerCase();
        const profile = profiles.find((p) => p.id.toLowerCase() === id);
        const fullName = profile?.fullName?.trim().toLowerCase();
        if (fullName) names.add(fullName);
      }
    }
  }
  return names;
}

function emailLocalPart(email: string): string {
  return email.split("@")[0]?.trim().toLowerCase() ?? "";
}

export function resolveSlackUserIdsForPodMemberEmails(
  channelRosterUserIds: string[],
  emailsBySlackId: Map<string, string>,
  memberEmails: Set<string>,
): string[] {
  if (memberEmails.size === 0) return [];
  const matched: string[] = [];
  for (const slackId of channelRosterUserIds) {
    const email = emailsBySlackId.get(slackId.toUpperCase());
    if (email && memberEmails.has(email)) matched.push(slackId.toUpperCase());
  }
  return matched;
}

/** Match pod keys to Slack ids via email, then CSV real name / username for `name:` keys. */
export function resolveSlackUserIdsForPodMembers(
  channelRosterUserIds: string[],
  emailsBySlackId: Map<string, string>,
  podMemberUserKeys: string[],
  channelRows: MentoringChannelMemberRow[],
  profiles: UserLookupProfile[],
): string[] {
  const rosterSet = new Set(channelRosterUserIds.map((id) => id.toUpperCase()));
  const memberEmails = collectEmailsForPodMemberKeys(podMemberUserKeys, profiles);
  const matched = new Set(
    resolveSlackUserIdsForPodMemberEmails(
      channelRosterUserIds,
      emailsBySlackId,
      memberEmails,
    ),
  );

  const displayNames = collectDisplayNamesForPodMemberKeys(
    podMemberUserKeys,
    profiles,
  );

  for (const row of channelRows) {
    const slackId = row.userId.trim().toUpperCase();
    if (!rosterSet.has(slackId)) continue;
    const username = row.slackUsername.trim().toLowerCase();
    const realName = row.realName?.trim().toLowerCase() ?? "";
    for (const email of memberEmails) {
      const local = emailLocalPart(email);
      if (local && username === local) matched.add(slackId);
    }
    if (realName && displayNames.has(realName)) matched.add(slackId);
  }

  const nameKeys = podMemberUserKeys
    .filter((k) => k.startsWith("name:"))
    .map((k) => k.slice("name:".length).toLowerCase());

  if (nameKeys.length > 0) {
    for (const row of channelRows) {
      const slackId = row.userId.trim().toUpperCase();
      if (!rosterSet.has(slackId)) continue;
      const realName = row.realName?.trim().toLowerCase() ?? "";
      const username = row.slackUsername?.trim().toLowerCase() ?? "";
      for (const needle of nameKeys) {
        if (!needle) continue;
        const exact =
          (realName && realName === needle) ||
          (username && username === needle);
        const fuzzy =
          needle.length >= 4 &&
          ((realName && (realName.startsWith(needle) || needle.startsWith(realName))) ||
            (username &&
              (username.startsWith(needle) || needle.startsWith(username))));
        if (exact || fuzzy) matched.add(slackId);
      }
    }
  }

  return [...matched];
}

/** Map canonical pod user keys to Slack member ids using channel CSV rows. */
export function buildUserKeyToSlackIdMapFromChannel(
  channelRows: MentoringChannelMemberRow[],
  directory: UserDirectoryEntry[] = [],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of channelRows) {
    const slackId = row.userId.trim().toUpperCase();
    const { userKey } = resolveUserKeyForSlackMember(row, directory);
    map.set(normalizeCanonicalUserKeyString(userKey), slackId);
    const email = row.email?.trim().toLowerCase();
    if (email) map.set(`email:${email}`, slackId);
  }
  return map;
}

export function resolveSlackIdsForPodUserKeys(
  userKeys: string[],
  userKeyToSlackId: Map<string, string>,
  profiles: UserLookupProfile[],
): Set<string> {
  const ids = new Set<string>();
  for (const key of userKeys) {
    for (const alias of menteeAuthorMatchKeys(key, profiles)) {
      const norm = normalizeCanonicalUserKeyString(alias);
      const slackId = userKeyToSlackId.get(norm);
      if (slackId) ids.add(slackId);
    }
  }
  return ids;
}

/** Optional extra mentors from env (`MENTORSHIP_EXTRA_MENTOR_SLACK_IDS`, `MENTORSHIP_MENTOR_SLACK_IDS`). */
export function parseExtraMentorSlackIdsFromEnv(): string[] {
  const ids = new Set<string>();
  for (const raw of [
    process.env.MENTORSHIP_EXTRA_MENTOR_SLACK_IDS,
    process.env.MENTORSHIP_MENTOR_SLACK_IDS,
  ]) {
    if (!raw?.trim()) continue;
    for (const part of raw.split(",")) {
      const id = part.trim().toUpperCase();
      if (/^[UW][A-Z0-9]{6,}$/i.test(id)) ids.add(id);
    }
  }
  return [...ids];
}

export function resolveMentorSlackUserIdsForChannel(input: {
  channelId: string;
  mentorUserKeys: string[];
  emailsBySlackId: Map<string, string>;
  messageMentorIds: Iterable<string>;
  profiles: UserLookupProfile[];
  channelRows: MentoringChannelMemberRow[];
  userKeyToSlackId?: Map<string, string>;
  extraMentorSlackUserIds?: Iterable<string>;
  channelRosterUserIds?: string[];
  /** Extra display names (e.g. from `pod_mentors.csv`) when Fleet profiles omit them. */
  mentorDisplayNames?: Iterable<string>;
}): Set<string> {
  const mentorIds = new Set<string>();
  for (const id of input.extraMentorSlackUserIds ?? []) {
    mentorIds.add(id.toUpperCase());
  }

  const userKeyToSlackId =
    input.userKeyToSlackId ??
    buildUserKeyToSlackIdMapFromChannel(input.channelRows);
  for (const slackId of resolveSlackIdsForPodUserKeys(
    input.mentorUserKeys,
    userKeyToSlackId,
    input.profiles,
  )) {
    mentorIds.add(slackId);
  }

  const roster = input.channelRosterUserIds ?? [];
  const fromMembers = resolveSlackUserIdsForPodMembers(
    roster,
    input.emailsBySlackId,
    input.mentorUserKeys,
    input.channelRows,
    input.profiles,
  );
  for (const slackId of fromMembers) mentorIds.add(slackId);

  const mentorEmails = collectEmailsForPodMemberKeys(
    input.mentorUserKeys,
    input.profiles,
  );
  const mentorDisplayNames = collectDisplayNamesForPodMemberKeys(
    input.mentorUserKeys,
    input.profiles,
  );
  for (const name of input.mentorDisplayNames ?? []) {
    const normalized = name.trim().toLowerCase();
    if (normalized) mentorDisplayNames.add(normalized);
  }

  for (const [slackId, email] of input.emailsBySlackId) {
    if (mentorEmails.has(email)) mentorIds.add(slackId);
  }

  for (const row of input.channelRows) {
    const email = row.email?.trim().toLowerCase();
    if (email && mentorEmails.has(email)) {
      mentorIds.add(row.userId.trim().toUpperCase());
    }
    const username = row.slackUsername.trim().toLowerCase();
    const realName = row.realName?.trim().toLowerCase() ?? "";
    for (const mentorEmail of mentorEmails) {
      const local = emailLocalPart(mentorEmail);
      if (local && username === local) {
        mentorIds.add(row.userId.trim().toUpperCase());
      }
    }
    if (realName && mentorDisplayNames.has(realName)) {
      mentorIds.add(row.userId.trim().toUpperCase());
    }
  }

  const messageMentorIds = [...input.messageMentorIds].map((id) =>
    id.toUpperCase(),
  );
  if (input.mentorUserKeys.length === 0) {
    for (const id of messageMentorIds) mentorIds.add(id);
  } else {
    const rowBySlackId = new Map(
      input.channelRows.map((r) => [r.userId.trim().toUpperCase(), r]),
    );
    for (const slackId of messageMentorIds) {
      if (mentorIds.has(slackId)) continue;
      const row = rowBySlackId.get(slackId);
      const realName = row?.realName?.trim().toLowerCase() ?? "";
      if (realName && mentorDisplayNames.has(realName)) {
        mentorIds.add(slackId);
      }
    }
  }

  return mentorIds;
}
