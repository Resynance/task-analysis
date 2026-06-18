import { existsSync } from "node:fs";
import Database from "better-sqlite3";
import {
  buildSlackEmailLookup,
  collectEmailsForPodMemberKeys,
  defaultMentoringChannelMembersCsvPath,
  filterChannelMemberRows,
  loadMentoringChannelMembersCsv,
  resolveSlackUserIdsForPodMemberEmails,
  resolveSlackUserIdsForPodMembers,
} from "@/lib/mentorship-channel-roster";
import { normalizeManualSlackUserIds } from "@/lib/core-team-applications-slack-user-ids";
import { lookupSlackUserProfilesForSlackUsers } from "@/lib/mentorship-slack-users";
import { loadUserLookupProfiles } from "@/lib/users-lookup";
import { isMentoringSlackChannelName } from "@/lib/mentorship-slack-channels";
import { resolveSlackChannelForPod } from "@/lib/mentorship-slack-channel";
import {
  lookupEmailsForSlackUsers,
  queryChannelHumanMessages,
  queryChannelRosterUserIds,
  type SlackHumanMessage,
} from "@/lib/mentorship-slack-engagement";
import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";
import { resolveSlackdumpSqlitePath } from "@/lib/slackdump-mentoring-export";
import {
  CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES,
} from "@/lib/core-team-applications-slack-channels";
import { resolveCoreTeamApplicationsSlackSqlitePath } from "@/lib/core-team-applications-slackdump";
import type {
  CoreTeamApplicantSlackChannelActivity,
  CoreTeamApplicantSlackSnapshot,
} from "@/lib/core-team-applications-shared";

export function isSlackThreadReply(message: SlackHumanMessage): boolean {
  if (message.parentId != null) return true;
  if (!message.threadTs) return false;
  const threadTs = Number.parseFloat(message.threadTs);
  if (!Number.isFinite(threadTs)) return false;
  return Math.abs(threadTs - message.ts) > 0.0001;
}

export function countUserSlackActivityInChannel(
  messages: SlackHumanMessage[],
  slackUserIds: Set<string>,
): { messageCount: number; responseCount: number } {
  let messageCount = 0;
  let responseCount = 0;
  for (const message of messages) {
    if (!slackUserIds.has(message.userId.toUpperCase())) continue;
    if (isSlackThreadReply(message)) responseCount += 1;
    else messageCount += 1;
  }
  return { messageCount, responseCount };
}

function normalizeEmail(email: string | null | undefined): string | null {
  const trimmed = email?.trim().toLowerCase();
  return trimmed || null;
}

function displayNameMatches(a: string, b: string): boolean {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (!left || !right) return false;
  return left === right;
}

function usernameLocalKeys(value: string): Set<string> {
  const lower = value.trim().toLowerCase();
  const keys = new Set<string>();
  if (!lower) return keys;
  keys.add(lower);
  keys.add(lower.replace(/\./g, ""));
  keys.add(lower.replace(/[._-]/g, ""));
  return keys;
}

function emailLocalMatchesSlackUsername(email: string, username: string): boolean {
  const local = email.split("@")[0]?.trim().toLowerCase() ?? "";
  if (!local) return false;
  const localKeys = usernameLocalKeys(local);
  for (const key of usernameLocalKeys(username)) {
    if (localKeys.has(key)) return true;
  }
  return false;
}

function applicantPodMemberKeys(input: {
  userId: string;
  email: string | null;
}): string[] {
  const keys = [`id:${input.userId.trim().toLowerCase()}`];
  const email = normalizeEmail(input.email);
  if (email) keys.push(`email:${email}`);
  return keys;
}

export function resolveApplicantSlackUserIds(input: {
  userId: string;
  email: string | null;
  displayName: string;
  manualSlackUserIds?: string[] | null;
  db: SqliteQuery;
  channelRosterUserIds: string[];
  channelMemberRows: ReturnType<typeof loadMentoringChannelMembersCsv>;
}): string[] {
  const manualIds = normalizeManualSlackUserIds(input.manualSlackUserIds);
  const matched = new Set(manualIds);
  const profiles = loadUserLookupProfiles();
  const profile = profiles.find(
    (row) => row.id.toLowerCase() === input.userId.trim().toLowerCase(),
  );
  const email = normalizeEmail(input.email) ?? normalizeEmail(profile?.email ?? null);
  const displayName = input.displayName.trim() || profile?.fullName?.trim() || "";
  const podMemberKeys = applicantPodMemberKeys({ userId: input.userId, email });

  const sqliteEmails = lookupEmailsForSlackUsers(input.db, input.channelRosterUserIds);
  const emailsBySlackId = buildSlackEmailLookup(
    input.channelRosterUserIds,
    sqliteEmails,
    input.channelMemberRows,
  );

  for (const slackId of resolveSlackUserIdsForPodMembers(
    input.channelRosterUserIds,
    emailsBySlackId,
    podMemberKeys,
    input.channelMemberRows,
    profiles,
  )) {
    matched.add(slackId);
  }

  const memberEmails = collectEmailsForPodMemberKeys(podMemberKeys, profiles);
  if (email) memberEmails.add(email);

  const archiveProfiles = lookupSlackUserProfilesForSlackUsers(
    input.db,
    input.channelRosterUserIds,
  );
  for (const slackId of input.channelRosterUserIds) {
    const archive = archiveProfiles.get(slackId.toUpperCase());
    if (!archive) continue;

    const archiveEmail = archive.email?.trim().toLowerCase() ?? null;
    if (archiveEmail && memberEmails.has(archiveEmail)) {
      matched.add(slackId.toUpperCase());
    }

    const username = archive.username?.trim() ?? "";
    if (username) {
      for (const memberEmail of memberEmails) {
        if (emailLocalMatchesSlackUsername(memberEmail, username)) {
          matched.add(slackId.toUpperCase());
        }
      }
    }

    const archiveName =
      archive.realName?.trim() || archive.displayName?.trim() || archive.profileName?.trim() || "";
    if (displayName && archiveName && displayNameMatches(displayName, archiveName)) {
      matched.add(slackId.toUpperCase());
    }
  }

  return [...matched];
}

function resolveChannelInArchive(
  db: SqliteQuery,
  channelName: string,
): { channelId: string; channelName: string } | null {
  const resolved = resolveSlackChannelForPod(db, channelName, null);
  if (!resolved) return null;
  return resolved;
}

function activityForChannel(
  db: SqliteQuery,
  channelName: string,
  applicant: {
    userId: string;
    email: string | null;
    displayName: string;
    slackUserIds: string[];
  },
  csvRows: ReturnType<typeof loadMentoringChannelMembersCsv>,
): CoreTeamApplicantSlackChannelActivity {
  const resolved = resolveChannelInArchive(db, channelName);
  if (!resolved) {
    return {
      channelName,
      channelId: null,
      messageCount: 0,
      responseCount: 0,
      matchedSlackUserIds: [],
      unavailableReason: "Channel not found in archive.",
    };
  }

  const channelRows = filterChannelMemberRows(csvRows, {
    channelId: resolved.channelId,
    channelName: resolved.channelName,
  });
  const roster = queryChannelRosterUserIds(db, resolved.channelId);
  const slackUserIds = resolveApplicantSlackUserIds({
    userId: applicant.userId,
    email: applicant.email,
    displayName: applicant.displayName,
    manualSlackUserIds: applicant.slackUserIds,
    db,
    channelRosterUserIds: roster,
    channelMemberRows: channelRows,
  });

  if (slackUserIds.length === 0) {
    return {
      channelName: resolved.channelName,
      channelId: resolved.channelId,
      messageCount: 0,
      responseCount: 0,
      matchedSlackUserIds: [],
      unavailableReason: applicant.email
        ? "No Slack user matched — add a Slack user ID manually below."
        : "Add an email or Slack user ID to improve matching.",
    };
  }

  const messages = queryChannelHumanMessages(db, resolved.channelId);
  const counts = countUserSlackActivityInChannel(messages, new Set(slackUserIds));
  return {
    channelName: resolved.channelName,
    channelId: resolved.channelId,
    messageCount: counts.messageCount,
    responseCount: counts.responseCount,
    matchedSlackUserIds: slackUserIds,
    unavailableReason: null,
  };
}

function listMentorshipChannelsForApplicant(
  applicant: {
    userId: string;
    email: string | null;
    displayName: string;
    slackUserIds: string[];
  },
  csvRows: ReturnType<typeof loadMentoringChannelMembersCsv>,
): Array<{ channelId: string; channelName: string }> {
  const profiles = loadUserLookupProfiles();
  const profile = profiles.find(
    (row) => row.id.toLowerCase() === applicant.userId.trim().toLowerCase(),
  );
  const email = normalizeEmail(applicant.email) ?? normalizeEmail(profile?.email ?? null);
  const displayName = applicant.displayName.trim() || profile?.fullName?.trim() || "";
  const memberEmails = collectEmailsForPodMemberKeys(
    applicantPodMemberKeys({ userId: applicant.userId, email }),
    profiles,
  );
  const byChannel = new Map<string, { channelId: string; channelName: string }>();

  const manualIds = new Set(applicant.slackUserIds.map((id) => id.toUpperCase()));

  for (const row of csvRows) {
    if (!isMentoringSlackChannelName(row.channelName)) continue;
    const slackId = row.userId.trim().toUpperCase();
    const rowEmail = normalizeEmail(row.email);
    const matchesManual = manualIds.has(slackId);
    const matchesEmail = rowEmail && memberEmails.has(rowEmail);
    const matchesName =
      row.realName && displayName && displayNameMatches(row.realName, displayName);
    const matchesUsername =
      rowEmail &&
      row.slackUsername &&
      emailLocalMatchesSlackUsername(rowEmail, row.slackUsername);
    if (!matchesManual && !matchesEmail && !matchesName && !matchesUsername) continue;
    byChannel.set(row.channelId, {
      channelId: row.channelId,
      channelName: row.channelName,
    });
  }

  return [...byChannel.values()].sort((a, b) =>
    a.channelName.localeCompare(b.channelName),
  );
}

function emptySlackSnapshot(reason: string | null): CoreTeamApplicantSlackSnapshot {
  return {
    computedAtIso: null,
    unavailableReason: reason,
    fixedChannels: CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES.map((channelName) => ({
      channelName,
      channelId: null,
      messageCount: 0,
      responseCount: 0,
      matchedSlackUserIds: [],
      unavailableReason: reason,
    })),
    mentorshipChannels: [],
  };
}

export function computeApplicantSlackSnapshot(input: {
  userId: string;
  email: string | null;
  displayName: string;
  slackUserIds?: string[] | null;
  projectRoot?: string;
}): CoreTeamApplicantSlackSnapshot {
  const applicant = {
    userId: input.userId,
    email: input.email,
    displayName: input.displayName,
    slackUserIds: normalizeManualSlackUserIds(input.slackUserIds),
  };
  const coreSqlitePath = resolveCoreTeamApplicationsSlackSqlitePath({
    projectRoot: input.projectRoot,
  });
  if (!coreSqlitePath) {
    return emptySlackSnapshot(
      "No Slack archive found. Run core team Slack fetch or weekly-slack-summary:fetch.",
    );
  }

  const csvPath = defaultMentoringChannelMembersCsvPath(input.projectRoot);
  const csvRows = existsSync(csvPath)
    ? loadMentoringChannelMembersCsv(csvPath)
    : [];

  const coreDb = new Database(coreSqlitePath, { readonly: true });
  try {
    const fixedChannels = CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES.map((channelName) =>
      activityForChannel(coreDb, channelName, applicant, csvRows),
    );

    let mentorshipChannels: CoreTeamApplicantSlackChannelActivity[] = [];
    let mentorshipUnavailable: string | null = null;

    try {
      const mentorshipSqlite = resolveSlackdumpSqlitePath({
        projectRoot: input.projectRoot,
      });
      const mentorshipDb = new Database(mentorshipSqlite, { readonly: true });
      try {
        const channels = listMentorshipChannelsForApplicant(applicant, csvRows);
        mentorshipChannels = channels.map((channel) =>
          activityForChannel(mentorshipDb, channel.channelName, applicant, csvRows),
        );
      } finally {
        mentorshipDb.close();
      }
    } catch {
      mentorshipUnavailable =
        "Mentorship Slack archive unavailable. Run npm run mentorship:slack-members -- --fetch.";
    }

    return {
      computedAtIso: new Date().toISOString(),
      unavailableReason: mentorshipUnavailable,
      fixedChannels,
      mentorshipChannels,
    };
  } finally {
    coreDb.close();
  }
}
