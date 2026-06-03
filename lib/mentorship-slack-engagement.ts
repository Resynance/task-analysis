import { existsSync, statSync } from "node:fs";
import Database from "better-sqlite3";
import {
  buildSlackEmailLookup,
  buildUserKeyToSlackIdMapFromChannel,
  defaultMentoringChannelMembersCsvPath,
  filterChannelMemberRows,
  loadMentoringChannelMembersCsv,
  parseExtraMentorSlackIdsFromEnv,
  resolveMentorSlackUserIdsForChannel,
  resolveSlackUserIdsForPodMembers as resolvePodMemberSlackIds,
} from "@/lib/mentorship-channel-roster";
import {
  mentorSlackIdsByChannelMap,
  queryMentoringChannelMentorsFromMessages,
} from "@/lib/mentorship-slack-mentors";
import {
  defaultPodMentorsCsvPath,
  loadPodMentorsFromDefaultPath,
} from "@/lib/mentorship-pod-mentors-sync";
import { resolveSlackChannelForPod } from "@/lib/mentorship-slack-channel";
import { podNumberForSlackChannelName } from "@/lib/mentorship-slack-channels";
import {
  resolveSlackdumpSqlitePath,
  type SqliteQuery,
} from "@/lib/slackdump-mentoring-export";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

export {
  formatActiveMemberRosterDetail,
  type ActiveMemberRosterScope,
} from "@/lib/mentorship-slack-engagement-shared";
import type { ActiveMemberRosterScope } from "@/lib/mentorship-slack-engagement-shared";

const MS_PER_DAY = 86400000;
const HUMAN_SUBTYPES = new Set([
  "",
  "thread_broadcast",
  "file_share",
  "file_comment",
]);

export type SlackHumanMessage = {
  id: number;
  ts: number;
  userId: string;
  threadTs: string | null;
  parentId: number | null;
};

export type WeeklyMessagePoint = {
  weekKey: string;
  label: string;
  messageCount: number;
};

export type ActiveMemberWindow = {
  windowDays: 7 | 30;
  activeCount: number;
  rosterCount: number;
  activePercent: number | null;
  /** Whether rosterCount is pod members matched in Slack vs full channel roster. */
  rosterScope: ActiveMemberRosterScope;
};

export type MentorReplyWindow = {
  windowDays: 7 | 30;
  menteeStartedThreads: number;
  mentorRepliedThreads: number;
  replyRatePercent: number | null;
};

export type PodSlackEngagementSnapshot = {
  channelId: string | null;
  channelName: string | null;
  sqlitePath: string | null;
  unavailableReason: string | null;
  /** Latest human message timestamp in this channel within the archive. */
  latestHumanMessageAtIso: string | null;
  /** When the sqlite file was last modified on disk. */
  archiveUpdatedAtIso: string | null;
  /** True when archive messages are clearly too old for short windows. */
  archiveLooksStale: boolean;
  weeklyMessages: WeeklyMessagePoint[];
  activeMembers: ActiveMemberWindow[];
  mentorReply: MentorReplyWindow[];
  computedAtIso: string;
};

const STALE_ARCHIVE_MS = 2 * MS_PER_DAY;

export function latestHumanMessageIso(
  messages: SlackHumanMessage[],
): string | null {
  if (messages.length === 0) return null;
  const maxTs = Math.max(...messages.map((m) => m.ts));
  return new Date(maxTs * 1000).toISOString();
}

export function slackArchiveLooksStale(
  latestHumanMessageAtIso: string | null,
  now: Date,
): boolean {
  if (!latestHumanMessageAtIso) return true;
  const latest = new Date(latestHumanMessageAtIso);
  if (Number.isNaN(latest.getTime())) return true;
  return now.getTime() - latest.getTime() > STALE_ARCHIVE_MS;
}

function emptyEngagementSnapshot(
  now: Date,
  partial: Partial<PodSlackEngagementSnapshot>,
): PodSlackEngagementSnapshot {
  return {
    channelId: null,
    channelName: null,
    sqlitePath: null,
    unavailableReason: null,
    latestHumanMessageAtIso: null,
    archiveUpdatedAtIso: null,
    archiveLooksStale: true,
    weeklyMessages: [],
    activeMembers: [],
    mentorReply: [],
    computedAtIso: now.toISOString(),
    ...partial,
  };
}

const CHANNEL_MESSAGES_SQL = `
WITH ranked AS (
  SELECT
    m.CHANNEL_ID AS channel_id,
    m.ID AS message_id,
    m.TS AS ts,
    m.THREAD_TS AS thread_ts,
    m.PARENT_ID AS parent_id,
    json_extract(CAST(m.DATA AS TEXT), '$.user') AS user_id,
    json_extract(CAST(m.DATA AS TEXT), '$.subtype') AS subtype,
    ROW_NUMBER() OVER (PARTITION BY m.CHANNEL_ID, m.ID ORDER BY m.CHUNK_ID DESC) AS rn
  FROM MESSAGE m
  INNER JOIN CHUNK ch ON m.CHUNK_ID = ch.ID
  WHERE ch.TYPE_ID IN (0, 1)
    AND m.CHANNEL_ID = @channelId
)
SELECT message_id, ts, thread_ts, parent_id, user_id, subtype
FROM ranked
WHERE rn = 1
ORDER BY CAST(ts AS REAL) ASC
`;

const CHANNEL_ROSTER_SQL = `
SELECT DISTINCT cu.USER_ID AS user_id
FROM CHANNEL_USER cu
WHERE cu.CHANNEL_ID = @channelId
`;


function parseSlackTs(ts: string): number {
  const n = Number.parseFloat(ts);
  return Number.isFinite(n) ? n : 0;
}

function isHumanMessage(subtype: string | null): boolean {
  const s = (subtype ?? "").trim().toLowerCase();
  return HUMAN_SUBTYPES.has(s);
}

export function queryChannelHumanMessages(
  db: SqliteQuery,
  channelId: string,
): SlackHumanMessage[] {
  const raw = db.prepare(CHANNEL_MESSAGES_SQL).all({
    channelId,
  }) as Array<{
    message_id: number;
    ts: string;
    thread_ts: string | null;
    parent_id: number | null;
    user_id: string | null;
    subtype: string | null;
  }>;

  const out: SlackHumanMessage[] = [];
  for (const r of raw) {
    if (!isHumanMessage(r.subtype)) continue;
    const userId = r.user_id?.trim();
    if (!userId) continue;
    out.push({
      id: r.message_id,
      ts: parseSlackTs(r.ts),
      userId: userId.toUpperCase(),
      threadTs: r.thread_ts?.trim() || null,
      parentId: r.parent_id,
    });
  }
  return out;
}

export function queryChannelRosterUserIds(
  db: SqliteQuery,
  channelId: string,
): string[] {
  const raw = db.prepare(CHANNEL_ROSTER_SQL).all({ channelId }) as Array<{
    user_id: string;
  }>;
  return [...new Set(raw.map((r) => r.user_id.trim().toUpperCase()).filter(Boolean))];
}

function isoWeekKeyFromUnixSeconds(sec: number): string {
  const d = new Date(sec * 1000);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / MS_PER_DAY + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** Monday (UTC) at the start of an ISO week key such as `2026-W20`. */
export function isoWeekStartUtc(weekKey: string): Date | null {
  const m = weekKey.match(/^(\d{4})-W(\d{2})$/);
  if (!m) return null;
  const year = Number.parseInt(m[1]!, 10);
  const week = Number.parseInt(m[2]!, 10);
  if (!Number.isFinite(year) || !Number.isFinite(week) || week < 1 || week > 53) {
    return null;
  }
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const isoDay = jan4.getUTCDay() || 7;
  const mondayWeek1 = new Date(jan4);
  mondayWeek1.setUTCDate(jan4.getUTCDate() - isoDay + 1);
  const monday = new Date(mondayWeek1);
  monday.setUTCDate(mondayWeek1.getUTCDate() + (week - 1) * 7);
  return monday;
}

/** X-axis label for weekly charts: week start date in UTC (e.g. `May 12`). */
export function formatIsoWeekKeyAsChartLabel(weekKey: string): string {
  const start = isoWeekStartUtc(weekKey);
  if (!start || Number.isNaN(start.getTime())) return weekKey;
  return start.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function recentIsoWeekKeys(until: Date, weekCount: number): string[] {
  const keys: string[] = [];
  let cursorMs = Date.UTC(
    until.getUTCFullYear(),
    until.getUTCMonth(),
    until.getUTCDate(),
  );
  for (let i = 0; i < weekCount; i += 1) {
    keys.push(isoWeekKeyFromUnixSeconds(cursorMs / 1000));
    cursorMs -= 7 * MS_PER_DAY;
  }
  return [...new Set(keys)].reverse();
}

export function buildWeeklyMessageSeries(
  messages: SlackHumanMessage[],
  options?: { weekCount?: number; until?: Date },
): WeeklyMessagePoint[] {
  const weekCount = options?.weekCount ?? 12;
  const until = options?.until ?? new Date();
  const weekKeys = recentIsoWeekKeys(until, weekCount);

  const counts = new Map<string, number>();
  for (const k of weekKeys) counts.set(k, 0);

  for (const m of messages) {
    const wk = isoWeekKeyFromUnixSeconds(m.ts);
    if (counts.has(wk)) {
      counts.set(wk, (counts.get(wk) ?? 0) + 1);
    }
  }

  return weekKeys.map((weekKey) => ({
    weekKey,
    label: formatIsoWeekKeyAsChartLabel(weekKey),
    messageCount: counts.get(weekKey) ?? 0,
  }));
}

function threadKeyForMessage(m: SlackHumanMessage): string {
  return (m.threadTs ?? String(m.ts)).trim();
}

type ThreadBucket = {
  messages: SlackHumanMessage[];
};

function groupMessagesByThread(
  messages: SlackHumanMessage[],
): Map<string, ThreadBucket> {
  const map = new Map<string, ThreadBucket>();
  for (const m of messages) {
    const key = threadKeyForMessage(m);
    const bucket = map.get(key) ?? { messages: [] };
    bucket.messages.push(m);
    map.set(key, bucket);
  }
  for (const bucket of map.values()) {
    bucket.messages.sort((a, b) => a.ts - b.ts);
  }
  return map;
}

export type ComputeMentorReplyRateOptions = {
  sinceSec: number;
  /** When true (default), standalone posts with no replies are excluded. */
  excludeSingleMessageThreads?: boolean;
};

export function computeMentorReplyRate(
  messages: SlackHumanMessage[],
  mentorUserIds: Set<string>,
  options: ComputeMentorReplyRateOptions,
): {
  menteeStartedThreads: number;
  mentorRepliedThreads: number;
  replyRatePercent: number | null;
} {
  const excludeSingleMessageThreads =
    options.excludeSingleMessageThreads !== false;
  const threads = groupMessagesByThread(messages);

  let menteeStartedThreads = 0;
  let mentorRepliedThreads = 0;

  for (const { messages: threadMsgs } of threads.values()) {
    if (threadMsgs.length === 0) continue;
    if (excludeSingleMessageThreads && threadMsgs.length < 2) continue;
    const starter = threadMsgs[0]!;
    if (starter.ts < options.sinceSec) continue;
    if (mentorUserIds.has(starter.userId)) continue;

    menteeStartedThreads += 1;
    const mentorReplied = threadMsgs
      .slice(1)
      .some((m) => mentorUserIds.has(m.userId));
    if (mentorReplied) mentorRepliedThreads += 1;
  }

  const replyRatePercent =
    menteeStartedThreads > 0
      ? Math.round((mentorRepliedThreads / menteeStartedThreads) * 1000) / 10
      : null;

  return { menteeStartedThreads, mentorRepliedThreads, replyRatePercent };
}

export type ChannelMemberMessageStats = {
  slackUserId: string;
  email: string | null;
  messageCount7d: number;
  messageCount30d: number;
  isMentor: boolean;
  /** Resolved labels for cross-pod / coaching context (empty when not loaded). */
  slackDisplayNames: Map<string, string>;
};

/** Per-roster-member human message counts for Slack leaderboards in cross-pod analysis. */
export function computeChannelMemberMessageStats(
  messages: SlackHumanMessage[],
  rosterUserIds: string[],
  mentorUserIds: Set<string>,
  emailsByUser: Map<string, string>,
  now: Date,
  slackDisplayNames: Map<string, string> = new Map(),
): ChannelMemberMessageStats[] {
  const roster = new Set(rosterUserIds.map((id) => id.toUpperCase()));
  const nowSec = now.getTime() / 1000;
  const since7 = nowSec - (7 * MS_PER_DAY) / 1000;
  const since30 = nowSec - (30 * MS_PER_DAY) / 1000;
  const counts = new Map<string, { c7: number; c30: number }>();

  for (const m of messages) {
    if (!roster.has(m.userId)) continue;
    const bucket = counts.get(m.userId) ?? { c7: 0, c30: 0 };
    if (m.ts >= since30) bucket.c30 += 1;
    if (m.ts >= since7) bucket.c7 += 1;
    counts.set(m.userId, bucket);
  }

  return [...counts.entries()]
    .map(([slackUserId, { c7, c30 }]) => ({
      slackUserId,
      email: emailsByUser.get(slackUserId) ?? null,
      messageCount7d: c7,
      messageCount30d: c30,
      isMentor: mentorUserIds.has(slackUserId),
      slackDisplayNames,
    }))
    .filter((r) => r.messageCount30d > 0 || r.messageCount7d > 0)
    .sort((a, b) => b.messageCount30d - a.messageCount30d || b.messageCount7d - a.messageCount7d);
}

/** Map pod membership keys to Slack user ids on the channel roster. */
export function resolveSlackUserIdsForPodMembers(
  channelRosterUserIds: string[],
  emailsBySlackId: Map<string, string>,
  podMemberUserKeys: string[],
  options?: {
    channelRows?: ReturnType<typeof loadMentoringChannelMembersCsv>;
    profiles?: ReturnType<typeof loadUserLookupProfiles>;
  },
): string[] {
  const profiles = options?.profiles ?? loadUserLookupProfiles();
  const channelRows = options?.channelRows ?? [];
  return resolvePodMemberSlackIds(
    channelRosterUserIds,
    emailsBySlackId,
    podMemberUserKeys,
    channelRows,
    profiles,
  );
}

export function computeActiveMemberWindows(
  messages: SlackHumanMessage[],
  rosterUserIds: string[],
  now: Date,
  options?: { rosterScope?: ActiveMemberRosterScope },
): ActiveMemberWindow[] {
  const roster = new Set(rosterUserIds.map((id) => id.toUpperCase()));
  const rosterCount = roster.size;
  const rosterScope = options?.rosterScope ?? "channel";
  const nowSec = now.getTime() / 1000;

  const windows: Array<7 | 30> = [7, 30];
  return windows.map((windowDays) => {
    const sinceSec = nowSec - windowDays * MS_PER_DAY / 1000;
    const active = new Set<string>();
    for (const m of messages) {
      if (m.ts < sinceSec) continue;
      if (roster.has(m.userId)) active.add(m.userId);
    }
    const activeCount = active.size;
    return {
      windowDays,
      activeCount,
      rosterCount,
      activePercent:
        rosterCount > 0
          ? Math.round((activeCount / rosterCount) * 1000) / 10
          : null,
      rosterScope,
    };
  });
}

export function lookupEmailsForSlackUsers(
  db: SqliteQuery,
  userIds: string[],
): Map<string, string> {
  const map = new Map<string, string>();
  if (userIds.length === 0) return map;

  const placeholders = userIds.map(() => "?").join(", ");
  const sql = `SELECT u.ID AS user_id,
       json_extract(CAST(u.DATA AS TEXT), '$.profile.email') AS email
FROM S_USER u
INNER JOIN (
  SELECT ID AS user_id, MAX(CHUNK_ID) AS mx
  FROM S_USER
  GROUP BY ID
) lu ON u.ID = lu.user_id AND u.CHUNK_ID = lu.mx
WHERE u.ID IN (${placeholders})`;
  const rows = db.prepare(sql).all(...userIds) as Array<{
    user_id: string;
    email: string | null;
  }>;
  for (const r of rows) {
    const email = r.email?.trim().toLowerCase();
    if (email) map.set(r.user_id.toUpperCase(), email);
  }
  return map;
}

/** Resolve mentor Slack user ids from Slack intro, CSV emails, and pod mentor keys. */
export function resolveMentorSlackUserIds(
  db: SqliteQuery,
  channelId: string,
  mentorUserKeys: string[],
  options?: {
    channelName?: string;
    channelMemberRows?: ReturnType<typeof loadMentoringChannelMembersCsv>;
    extraMentorSlackUserIds?: Iterable<string>;
  },
): Set<string> {
  const fromMessages = mentorSlackIdsByChannelMap(
    queryMentoringChannelMentorsFromMessages(db, "mentoring", {
      maxMessagesPerChannel: 120,
    }),
  ).get(channelId);

  const roster = queryChannelRosterUserIds(db, channelId);
  const sqliteEmails = lookupEmailsForSlackUsers(db, roster);

  let channelRows = options?.channelMemberRows;
  if (!channelRows) {
    const csvPath = defaultMentoringChannelMembersCsvPath();
    if (existsSync(csvPath)) {
      channelRows = filterChannelMemberRows(loadMentoringChannelMembersCsv(csvPath), {
        channelId,
        channelName: options?.channelName,
      });
    } else {
      channelRows = [];
    }
  }

  const emailsBySlackId = buildSlackEmailLookup(roster, sqliteEmails, channelRows);
  const profiles = loadUserLookupProfiles();
  const userKeyToSlackId = buildUserKeyToSlackIdMapFromChannel(channelRows);

  const podNumber = options?.channelName
    ? podNumberForSlackChannelName(options.channelName)
    : null;
  const mentorDisplayNames =
    podNumber != null && existsSync(defaultPodMentorsCsvPath())
      ? (loadPodMentorsFromDefaultPath(profiles).get(podNumber) ?? []).map(
          (m) => m.name,
        )
      : [];

  return resolveMentorSlackUserIdsForChannel({
    channelId,
    mentorUserKeys,
    emailsBySlackId,
    messageMentorIds: fromMessages ?? [],
    profiles,
    channelRows,
    userKeyToSlackId,
    extraMentorSlackUserIds: options?.extraMentorSlackUserIds ?? parseExtraMentorSlackIdsFromEnv(),
    channelRosterUserIds: roster,
    mentorDisplayNames,
  });
}

export type PodMemberRoleInput = "MENTOR" | "MENTEE";

export type ComputePodSlackEngagementInput = {
  podName: string;
  podDescription: string | null;
  /** @deprecated Prefer podMembers — keys with role MENTOR drive mentor reply detection. */
  mentorUserKeys: string[];
  /** Pod roster with roles; all MENTOR rows are included in mentor Slack matching. */
  podMembers?: Array<{ userKey: string; role: PodMemberRoleInput }>;
  /** Extra Slack user ids (U…/W…) counted as mentors for reply rate. */
  extraMentorSlackUserIds?: string[];
  /** When set, active-member stats use matched pod members instead of full channel roster. */
  podMemberUserKeys?: string[];
  sqlitePath?: string;
  archiveUpdatedAtIso?: string;
  now?: Date;
};

function mentorUserKeysFromInput(input: ComputePodSlackEngagementInput): string[] {
  if (input.podMembers?.length) {
    const fromRoles = input.podMembers
      .filter((m) => m.role === "MENTOR")
      .map((m) => m.userKey);
    if (fromRoles.length > 0) return fromRoles;
  }
  return input.mentorUserKeys;
}

function extraMentorSlackIdsFromInput(
  input: ComputePodSlackEngagementInput,
): string[] {
  const ids = new Set(parseExtraMentorSlackIdsFromEnv());
  for (const id of input.extraMentorSlackUserIds ?? []) {
    const normalized = id.trim().toUpperCase();
    if (/^[UW][A-Z0-9]{6,}$/i.test(normalized)) ids.add(normalized);
  }
  return [...ids];
}

export function computePodSlackEngagementFromDb(
  db: SqliteQuery,
  input: ComputePodSlackEngagementInput,
): PodSlackEngagementSnapshot {
  const now = input.now ?? new Date();
  const channel = resolveSlackChannelForPod(db, input.podName, input.podDescription);
  if (!channel) {
    return emptyEngagementSnapshot(now, {
      sqlitePath: input.sqlitePath ?? null,
      unavailableReason:
        "No matching Slack channel in the archive. Re-import pods or run mentorship:slack-members --fetch.",
    });
  }

  const messages = queryChannelHumanMessages(db, channel.channelId);
  const latestHumanMessageAtIso = latestHumanMessageIso(messages);
  const archiveLooksStale = slackArchiveLooksStale(latestHumanMessageAtIso, now);
  const channelRoster = queryChannelRosterUserIds(db, channel.channelId);
  const sqliteEmails = lookupEmailsForSlackUsers(db, channelRoster);

  const csvPath = defaultMentoringChannelMembersCsvPath();
  const channelRows = existsSync(csvPath)
    ? filterChannelMemberRows(loadMentoringChannelMembersCsv(csvPath), {
        channelId: channel.channelId,
        channelName: channel.channelName,
      })
    : [];
  const emailsBySlackId = buildSlackEmailLookup(
    channelRoster,
    sqliteEmails,
    channelRows,
  );

  const mentorUserKeys = mentorUserKeysFromInput(input);
  const mentorIds = resolveMentorSlackUserIds(
    db,
    channel.channelId,
    mentorUserKeys,
    {
      channelName: channel.channelName,
      channelMemberRows: channelRows,
      extraMentorSlackUserIds: extraMentorSlackIdsFromInput(input),
    },
  );

  const profiles = loadUserLookupProfiles();
  const podMemberCount = input.podMemberUserKeys?.length ?? 0;
  const podRoster =
    podMemberCount > 0
      ? resolveSlackUserIdsForPodMembers(
          channelRoster,
          emailsBySlackId,
          input.podMemberUserKeys!,
          { channelRows, profiles },
        )
      : [];
  const podSyncedToChannel =
    podMemberCount > 0 && podMemberCount === channelRoster.length;
  const podRosterCoversMembers =
    podMemberCount > 0 && podRoster.length >= podMemberCount * 0.75;
  let activeRoster = channelRoster;
  let activeRosterScope: ActiveMemberRosterScope = "channel";
  if (podRosterCoversMembers) {
    activeRoster = podRoster;
    activeRosterScope = "pod";
  } else if (podSyncedToChannel) {
    activeRoster = channelRoster;
    activeRosterScope = "pod";
  }

  const nowSec = now.getTime() / 1000;
  const weeklyMessages = buildWeeklyMessageSeries(messages, { until: now });
  const activeMembers = computeActiveMemberWindows(messages, activeRoster, now, {
    rosterScope: activeRosterScope,
  });

  const mentorReply: MentorReplyWindow[] = ([7, 30] as const).map((windowDays) => {
    const sinceSec = nowSec - (windowDays * MS_PER_DAY) / 1000;
    const r = computeMentorReplyRate(messages, mentorIds, { sinceSec });
    return {
      windowDays,
      menteeStartedThreads: r.menteeStartedThreads,
      mentorRepliedThreads: r.mentorRepliedThreads,
      replyRatePercent: r.replyRatePercent,
    };
  });

  return {
    channelId: channel.channelId,
    channelName: channel.channelName,
    sqlitePath: input.sqlitePath ?? null,
    unavailableReason: null,
    latestHumanMessageAtIso,
    archiveUpdatedAtIso: input.archiveUpdatedAtIso ?? null,
    archiveLooksStale,
    weeklyMessages,
    activeMembers,
    mentorReply,
    computedAtIso: now.toISOString(),
  };
}

export function loadPodSlackEngagement(
  input: ComputePodSlackEngagementInput & {
    projectRoot?: string;
  },
): PodSlackEngagementSnapshot {
  const now = input.now ?? new Date();
  try {
    const sqlitePath = resolveSlackdumpSqlitePath({
      explicit: input.sqlitePath,
      projectRoot: input.projectRoot,
    });
    const archiveUpdatedAtIso = statSync(sqlitePath).mtime.toISOString();
    const db = new Database(sqlitePath, { readonly: true, fileMustExist: true });
    try {
      return computePodSlackEngagementFromDb(db, {
        ...input,
        sqlitePath,
        archiveUpdatedAtIso,
      });
    } finally {
      db.close();
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return emptyEngagementSnapshot(now, {
      sqlitePath: input.sqlitePath ?? null,
      unavailableReason: message,
    });
  }
}
