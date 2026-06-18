import "server-only";

import { existsSync } from "node:fs";
import Database from "better-sqlite3";
import {
  CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES,
  CORE_TEAM_SLACK_ANALYSIS_EXCLUDE_CHANNEL_NAME,
} from "@/lib/core-team-applications-slack-channels";
import {
  isSlackThreadReply,
} from "@/lib/core-team-applications-slack-stats";
import {
  loadCoreTeamApplicationsSlackArchiveStatus,
  resolveCoreTeamApplicationsSlackSqlitePath,
} from "@/lib/core-team-applications-slackdump";
import { discoverProjectSlackArchiveSqlitePaths } from "@/lib/slack-archive-discovery";
import { defaultWeeklySlackSummarySqlitePath } from "@/lib/weekly-slack-summary-slackdump";
import type { CoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-shared";
import { loadCoreTeamSlackAnalysisEngagementMap } from "@/lib/core-team-slack-analysis-engagement-store";
import {
  coreTeamSlackAnalysisActivityWindow,
  coreTeamSlackAnalysisUserPrimaryLabel,
  filterSlackHumanMessagesInWindow,
  type CoreTeamSlackAnalysisChannelActivity,
  type CoreTeamSlackAnalysisDashboard,
  type CoreTeamSlackAnalysisUserRow,
} from "@/lib/core-team-slack-analysis-shared";
import {
  queryChannelHumanMessages,
  queryChannelRosterUserIds,
  type SlackHumanMessage,
} from "@/lib/mentorship-slack-engagement";
import { resolveSlackChannelForPod } from "@/lib/mentorship-slack-channel";
import {
  defaultMentoringChannelMembersCsvPath,
  loadMentoringChannelMembersCsv,
} from "@/lib/mentorship-channel-roster";
import {
  composeSlackUserLabel,
  lookupSlackUserLabelsForSlackUsers,
  lookupSlackUserProfilesForSlackUsers,
  loadSlackUserDisplayNames,
  loadSlackUserDisplayNamesEnriched,
  mergeSlackUserLabel,
  slackLabelIsUnresolvedId,
  type SlackUserArchiveProfile,
} from "@/lib/mentorship-slack-users";
import { lookupEmailsForSlackUsers } from "@/lib/mentorship-slack-engagement";
import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";

type UserAccumulator = {
  messageCount: number;
  responseCount: number;
  byChannel: Map<string, CoreTeamSlackAnalysisChannelActivity>;
};

function isLikelySlackBotUserId(userId: string): boolean {
  const id = userId.trim().toUpperCase();
  return id.startsWith("B") || id === "USLACKBOT";
}

function emptyChannelActivity(
  channelName: string,
  channelId: string | null,
): CoreTeamSlackAnalysisChannelActivity {
  return {
    channelName,
    channelId,
    messageCount: 0,
    responseCount: 0,
  };
}

export function aggregateSlackUserActivity(input: {
  channels: Array<{
    channelName: string;
    channelId: string | null;
    messages: SlackHumanMessage[];
  }>;
}): Map<string, UserAccumulator> {
  const byUser = new Map<string, UserAccumulator>();

  for (const channel of input.channels) {
    for (const message of channel.messages) {
      const slackUserId = message.userId.trim().toUpperCase();
      if (!slackUserId || isLikelySlackBotUserId(slackUserId)) continue;

      let acc = byUser.get(slackUserId);
      if (!acc) {
        acc = { messageCount: 0, responseCount: 0, byChannel: new Map() };
        byUser.set(slackUserId, acc);
      }

      let channelAcc = acc.byChannel.get(channel.channelName);
      if (!channelAcc) {
        channelAcc = emptyChannelActivity(channel.channelName, channel.channelId);
        acc.byChannel.set(channel.channelName, channelAcc);
      }

      if (isSlackThreadReply(message)) {
        acc.responseCount += 1;
        channelAcc.responseCount += 1;
      } else {
        acc.messageCount += 1;
        channelAcc.messageCount += 1;
      }
    }
  }

  return byUser;
}

export function filterSlackUserActivityExcludingIds(
  byUser: Map<string, UserAccumulator>,
  excludedSlackUserIds: Iterable<string>,
): { filtered: Map<string, UserAccumulator>; excludedCount: number } {
  const excluded = new Set(
    [...excludedSlackUserIds].map((id) => id.trim().toUpperCase()).filter(Boolean),
  );
  if (excluded.size === 0) {
    return { filtered: byUser, excludedCount: 0 };
  }

  const filtered = new Map<string, UserAccumulator>();
  let excludedCount = 0;
  for (const [slackUserId, acc] of byUser) {
    if (excluded.has(slackUserId)) {
      excludedCount += 1;
      continue;
    }
    filtered.set(slackUserId, acc);
  }
  return { filtered, excludedCount };
}

function excludedCoreTeamSlackUserIdsFromDb(
  db: SqliteQuery,
): Set<string> | null {
  const resolved = resolveCoreTeamChannel(
    db,
    CORE_TEAM_SLACK_ANALYSIS_EXCLUDE_CHANNEL_NAME,
  );
  if (!resolved) return null;
  return new Set(queryChannelRosterUserIds(db, resolved.channelId));
}

/** Core-team roster lives in the weekly Slack summary archive when using a dedicated core-team DB. */
function loadExcludedCoreTeamSlackUserIds(
  activityDb: SqliteQuery,
  projectRoot?: string,
): Set<string> {
  const fromActivityDb = excludedCoreTeamSlackUserIdsFromDb(activityDb);
  if (fromActivityDb) return fromActivityDb;

  const weeklyPath = defaultWeeklySlackSummarySqlitePath(projectRoot);
  if (!weeklyPath || !existsSync(weeklyPath)) return new Set();

  const weeklyDb = new Database(weeklyPath, { readonly: true });
  try {
    return excludedCoreTeamSlackUserIdsFromDb(weeklyDb) ?? new Set();
  } finally {
    weeklyDb.close();
  }
}

function resolveCoreTeamChannel(
  db: SqliteQuery,
  channelName: string,
): { channelId: string; channelName: string } | null {
  const resolved = resolveSlackChannelForPod(db, channelName, null);
  if (!resolved) return null;
  return resolved;
}

function openSupplementarySlackArchiveDbs(
  projectRoot: string | undefined,
  primarySqlitePath: string,
): Database.Database[] {
  const paths = discoverProjectSlackArchiveSqlitePaths(projectRoot, {
    excludePaths: [primarySqlitePath],
  });
  const dbs: Database.Database[] = [];
  for (const archivePath of paths) {
    try {
      dbs.push(new Database(archivePath, { readonly: true }));
    } catch {
      // Skip unreadable archives.
    }
  }
  return dbs;
}

function mergeLabelsFromArchiveDb(
  labels: Map<string, string>,
  db: SqliteQuery,
  userIds: readonly string[],
  channelIds: string[],
): void {
  enrichLabelsFromChannels(labels, db, channelIds, userIds);
  mergeLabelsForUsers(labels, lookupSlackUserLabelsForSlackUsers(db, userIds), userIds);
  mergeLabelsForUsers(labels, loadSlackUserDisplayNames(db), userIds);
  applyEmailFallbackLabels(labels, db, userIds);
}

function mergeSlackUserProfiles(
  primary: Map<string, SlackUserArchiveProfile>,
  secondary: Map<string, SlackUserArchiveProfile>,
): Map<string, SlackUserArchiveProfile> {
  const merged = new Map(primary);
  for (const [id, profile] of secondary) {
    const existing = merged.get(id);
    if (!existing) {
      merged.set(id, profile);
      continue;
    }
    merged.set(id, {
      username: existing.username ?? profile.username,
      realName: existing.realName ?? profile.realName,
      displayName: existing.displayName ?? profile.displayName,
      profileName: existing.profileName ?? profile.profileName,
      email: existing.email ?? profile.email,
    });
  }
  return merged;
}

function mergeLabelsForUsers(
  target: Map<string, string>,
  source: Map<string, string>,
  userIds: readonly string[],
): void {
  for (const id of userIds) {
    mergeSlackUserLabel(target, id, source.get(id));
  }
}

function enrichLabelsFromChannels(
  labels: Map<string, string>,
  db: SqliteQuery,
  channelIds: string[],
  userIds: readonly string[],
): void {
  for (const channelId of channelIds) {
    if (!channelId) continue;
    const enriched = loadSlackUserDisplayNamesEnriched(db, channelId);
    mergeLabelsForUsers(labels, enriched, userIds);
  }
}

function loadLabelsFromMentoringCsv(
  userIds: readonly string[],
  projectRoot?: string,
): Map<string, string> {
  const csvPath = defaultMentoringChannelMembersCsvPath(projectRoot);
  if (!existsSync(csvPath)) return new Map();

  const wanted = new Set(userIds);
  const best = new Map<
    string,
    { realName: string | null; username: string | null; email: string | null }
  >();

  for (const row of loadMentoringChannelMembersCsv(csvPath)) {
    const id = row.userId.trim().toUpperCase();
    if (!wanted.has(id)) continue;
    const previous = best.get(id);
    best.set(id, {
      realName: previous?.realName ?? (row.realName?.trim() || null),
      username: previous?.username ?? (row.slackUsername?.trim() || null),
      email: previous?.email ?? (row.email?.trim().toLowerCase() || null),
    });
  }

  const labels = new Map<string, string>();
  for (const [id, info] of best) {
    const label = composeSlackUserLabel({
      userId: id,
      realName: info.realName,
      username: info.username,
    });
    if (label && !slackLabelIsUnresolvedId(label, id)) {
      labels.set(id, label);
    } else if (info.email) {
      labels.set(id, info.email);
    }
  }
  return labels;
}

function unresolvedSlackUserIds(
  userIds: readonly string[],
  labels: Map<string, string>,
): string[] {
  return userIds.filter((id) => {
    const label = labels.get(id);
    return !label || slackLabelIsUnresolvedId(label, id);
  });
}

function applyEmailFallbackLabels(
  labels: Map<string, string>,
  db: SqliteQuery,
  userIds: string[],
): void {
  const unresolved = unresolvedSlackUserIds(userIds, labels);
  if (unresolved.length === 0) return;
  const emails = lookupEmailsForSlackUsers(db, unresolved);
  for (const id of unresolved) {
    const email = emails.get(id);
    if (email) mergeSlackUserLabel(labels, id, email);
  }
}

function loadSlackLabelsForUsers(
  userIds: string[],
  activityDb: SqliteQuery,
  activityChannelIds: string[],
  projectRoot?: string,
  primarySqlitePath?: string,
): Map<string, string> {
  const labels = new Map<string, string>();

  mergeLabelsFromArchiveDb(labels, activityDb, userIds, activityChannelIds);

  const supplementaryDbs = primarySqlitePath
    ? openSupplementarySlackArchiveDbs(projectRoot, primarySqlitePath)
    : [];
  try {
    for (const archiveDb of supplementaryDbs) {
      const channelIds = CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES.map(
        (channelName) => resolveCoreTeamChannel(archiveDb, channelName)?.channelId,
      ).filter((channelId): channelId is string => Boolean(channelId));
      mergeLabelsFromArchiveDb(labels, archiveDb, userIds, channelIds);
    }
  } finally {
    for (const archiveDb of supplementaryDbs) {
      archiveDb.close();
    }
  }

  mergeLabelsForUsers(labels, loadLabelsFromMentoringCsv(userIds, projectRoot), userIds);
  applyEmailFallbackLabels(labels, activityDb, userIds);

  return labels;
}

function loadMergedSlackUserProfiles(
  userIds: string[],
  activityDb: SqliteQuery,
  projectRoot?: string,
  primarySqlitePath?: string,
): Map<string, SlackUserArchiveProfile> {
  let profiles = lookupSlackUserProfilesForSlackUsers(activityDb, userIds);

  const supplementaryDbs = primarySqlitePath
    ? openSupplementarySlackArchiveDbs(projectRoot, primarySqlitePath)
    : [];
  try {
    for (const archiveDb of supplementaryDbs) {
      profiles = mergeSlackUserProfiles(
        profiles,
        lookupSlackUserProfilesForSlackUsers(archiveDb, userIds),
      );
    }
  } finally {
    for (const archiveDb of supplementaryDbs) {
      archiveDb.close();
    }
  }

  return profiles;
}

function userRowsFromAccumulators(
  byUser: Map<string, UserAccumulator>,
  profiles: Map<string, SlackUserArchiveProfile>,
  labels: Map<string, string>,
  channelNames: readonly string[],
  engagementBySlackUserId: Map<string, CoreTeamApplicantSlackEngagementAnalysis>,
): CoreTeamSlackAnalysisUserRow[] {
  const rows: CoreTeamSlackAnalysisUserRow[] = [];

  for (const [slackUserId, acc] of byUser) {
    const profile = profiles.get(slackUserId);
    const slackLabel = labels.get(slackUserId) ?? null;
    const channels = channelNames.map((channelName) => {
      const existing = acc.byChannel.get(channelName);
      return (
        existing ?? emptyChannelActivity(channelName, null)
      );
    });

    rows.push({
      slackUserId,
      slackLabel,
      displayName:
        profile?.realName?.trim() ||
        profile?.displayName?.trim() ||
        profile?.profileName?.trim() ||
        null,
      email: profile?.email ?? null,
      username: profile?.username ?? null,
      messageCount: acc.messageCount,
      responseCount: acc.responseCount,
      totalActivity: acc.messageCount + acc.responseCount,
      channels,
      slackEngagement: engagementBySlackUserId.get(slackUserId) ?? null,
    });
  }

  rows.sort((a, b) => {
    if (b.totalActivity !== a.totalActivity) {
      return b.totalActivity - a.totalActivity;
    }
    if (b.messageCount !== a.messageCount) {
      return b.messageCount - a.messageCount;
    }
    return coreTeamSlackAnalysisUserPrimaryLabel(a).localeCompare(
      coreTeamSlackAnalysisUserPrimaryLabel(b),
      undefined,
      { sensitivity: "base" },
    );
  });

  return rows;
}

export function loadCoreTeamSlackAnalysisDashboard(
  projectRoot?: string,
  options?: { now?: Date },
): CoreTeamSlackAnalysisDashboard {
  const now = options?.now ?? new Date();
  const activityWindow = coreTeamSlackAnalysisActivityWindow(now);
  const archive = loadCoreTeamApplicationsSlackArchiveStatus(projectRoot);
  const sqlitePath = resolveCoreTeamApplicationsSlackSqlitePath({ projectRoot });
  const channelNames = [...CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES];

  if (!sqlitePath) {
    return {
      computedAtIso: null,
      unavailableReason:
        "No Slack archive found. Run Slack fetch on core team applications or weekly-slack-summary:fetch.",
      archiveSqlitePath: archive.dedicatedPath,
      archiveUpdatedAtIso: null,
      usingWeeklyFallback: false,
      channelNames,
      excludeChannelName: CORE_TEAM_SLACK_ANALYSIS_EXCLUDE_CHANNEL_NAME,
      excludedCoreTeamMemberCount: 0,
      activityWindow: {
        windowDays: activityWindow.windowDays,
        sinceIso: activityWindow.sinceIso,
        untilIso: activityWindow.untilIso,
      },
      users: [],
    };
  }

  const db = new Database(sqlitePath, { readonly: true });
  try {
    const channelInputs: Array<{
      channelName: string;
      channelId: string | null;
      messages: SlackHumanMessage[];
    }> = [];

    for (const channelName of channelNames) {
      const resolved = resolveCoreTeamChannel(db, channelName);
      if (!resolved) {
        channelInputs.push({ channelName, channelId: null, messages: [] });
        continue;
      }
      channelInputs.push({
        channelName: resolved.channelName,
        channelId: resolved.channelId,
        messages: filterSlackHumanMessagesInWindow(
          queryChannelHumanMessages(db, resolved.channelId),
          activityWindow.sinceSec,
          activityWindow.untilSec,
        ),
      });
    }

    const byUser = aggregateSlackUserActivity({ channels: channelInputs });
    const excludedIds = loadExcludedCoreTeamSlackUserIds(db, projectRoot);
    const { filtered, excludedCount } = filterSlackUserActivityExcludingIds(
      byUser,
      excludedIds,
    );
    const userIds = [...filtered.keys()];
    const activityChannelIds = channelInputs
      .map((channel) => channel.channelId)
      .filter((channelId): channelId is string => Boolean(channelId));
    const profiles = loadMergedSlackUserProfiles(
      userIds,
      db,
      projectRoot,
      sqlitePath,
    );
    const labels = loadSlackLabelsForUsers(
      userIds,
      db,
      activityChannelIds,
      projectRoot,
      sqlitePath,
    );
    const engagementBySlackUserId = loadCoreTeamSlackAnalysisEngagementMap();
    const users = userRowsFromAccumulators(
      filtered,
      profiles,
      labels,
      channelNames,
      engagementBySlackUserId,
    );

    const resolvedChannelCount = channelInputs.filter((channel) => channel.channelId).length;
    const unavailableReason =
      resolvedChannelCount === 0
        ? "Archive found but none of the designer channels were resolved."
        : null;

    return {
      computedAtIso: now.toISOString(),
      unavailableReason,
      archiveSqlitePath: sqlitePath,
      archiveUpdatedAtIso: archive.updatedAtIso,
      usingWeeklyFallback: archive.usingWeeklyFallback,
      channelNames,
      excludeChannelName: CORE_TEAM_SLACK_ANALYSIS_EXCLUDE_CHANNEL_NAME,
      excludedCoreTeamMemberCount: excludedCount,
      activityWindow: {
        windowDays: activityWindow.windowDays,
        sinceIso: activityWindow.sinceIso,
        untilIso: activityWindow.untilIso,
      },
      users,
    };
  } finally {
    db.close();
  }
}
