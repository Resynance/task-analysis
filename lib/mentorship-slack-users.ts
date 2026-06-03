import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";
import { lookupEmailsForSlackUsers } from "@/lib/mentorship-slack-engagement";

const SLACK_USERS_SQL = `
SELECT
  u.ID AS user_id,
  u.USERNAME AS username,
  json_extract(CAST(u.DATA AS TEXT), '$.profile.real_name') AS real_name,
  json_extract(CAST(u.DATA AS TEXT), '$.profile.display_name') AS display_name
FROM S_USER u
INNER JOIN (
  SELECT ID AS user_id, MAX(CHUNK_ID) AS mx
  FROM S_USER
  GROUP BY ID
) lu ON u.ID = lu.user_id AND u.CHUNK_ID = lu.mx
`;

const CHANNEL_MESSAGE_USER_LABELS_SQL = `
WITH ranked AS (
  SELECT
    json_extract(CAST(m.DATA AS TEXT), '$.user') AS user_id,
    m.TXT AS text,
    json_extract(CAST(m.DATA AS TEXT), '$.user_profile.display_name') AS display_name,
    json_extract(CAST(m.DATA AS TEXT), '$.user_profile.real_name') AS real_name,
    json_extract(CAST(m.DATA AS TEXT), '$.user_profile.name') AS profile_name,
    ROW_NUMBER() OVER (PARTITION BY m.ID ORDER BY m.CHUNK_ID DESC) AS rn
  FROM MESSAGE m
  INNER JOIN CHUNK ch ON m.CHUNK_ID = ch.ID
  WHERE ch.TYPE_ID IN (0, 1)
    AND m.CHANNEL_ID = @channelId
)
SELECT user_id, text, display_name, real_name, profile_name
FROM ranked
WHERE rn = 1
  AND user_id IS NOT NULL
  AND TRIM(user_id) != ''
`;

/** Slack member id (`U…` / `W…`). */
export const SLACK_MEMBER_ID_RE = /^[UW][A-Z0-9]{6,}$/i;

/** Slack user mention with optional display label: `<@U123|Ada>`. */
export const SLACK_USER_MENTION_WITH_LABEL_RE = /<@(U[A-Z0-9]+)\|([^>]+)>/gi;

export function composeSlackUserLabel(input: {
  userId: string;
  realName?: string | null;
  displayName?: string | null;
  profileName?: string | null;
  username?: string | null;
}): string | null {
  const real = input.realName?.trim();
  const display = input.displayName?.trim();
  const profileName = input.profileName?.trim();
  const username = input.username?.trim();
  const name = real || display || profileName;
  if (name && username && name.toLowerCase() !== username.toLowerCase()) {
    return `${name} (@${username})`;
  }
  if (name) return name;
  if (username) return `@${username}`;
  return null;
}

export function slackLabelIsUnresolvedId(label: string, userId: string): boolean {
  const normalizedLabel = label.trim().toUpperCase();
  const normalizedId = userId.trim().toUpperCase();
  return normalizedLabel === normalizedId || normalizedLabel === `@${normalizedId}`;
}

function mergeSlackUserLabel(
  map: Map<string, string>,
  userId: string,
  label: string | null | undefined,
): void {
  const id = userId.trim().toUpperCase();
  const next = label?.trim();
  if (!id || !next) return;
  const existing = map.get(id);
  if (!existing || slackLabelIsUnresolvedId(existing, id)) {
    map.set(id, next);
  }
}

/** Parse `<@U123|Display Name>` labels embedded in message text. */
export function extractSlackMentionLabelsFromText(text: string): Map<string, string> {
  const map = new Map<string, string>();
  const re = new RegExp(SLACK_USER_MENTION_WITH_LABEL_RE.source, "gi");
  for (const match of text.matchAll(re)) {
    const id = match[1]?.trim().toUpperCase();
    const label = match[2]?.trim();
    if (id && label) map.set(id, label);
  }
  return map;
}

export function extractSlackUserIdFromReference(value: string): string | null {
  const trimmed = value.trim();
  const mentionWithLabel = trimmed.match(/^<@(U[A-Z0-9]+)(?:\|[^>]+)?>$/i);
  if (mentionWithLabel?.[1]) return mentionWithLabel[1].toUpperCase();
  if (SLACK_MEMBER_ID_RE.test(trimmed)) return trimmed.toUpperCase();
  return null;
}

/** Latest Slack profile label per user id (uppercase `U…`). */
export function loadSlackUserDisplayNames(db: SqliteQuery): Map<string, string> {
  const raw = db.prepare(SLACK_USERS_SQL).all() as Array<{
    user_id: string;
    username: string | null;
    real_name: string | null;
    display_name: string | null;
  }>;
  const map = new Map<string, string>();
  for (const r of raw) {
    const id = r.user_id.trim().toUpperCase();
    const label =
      composeSlackUserLabel({
        userId: id,
        realName: r.real_name,
        displayName: r.display_name,
        username: r.username,
      }) ?? id;
    map.set(id, label);
  }
  return map;
}

/**
 * Build display names from S_USER, per-message user_profile payloads, mention labels,
 * and profile emails for authors in a channel archive.
 */
export function loadSlackUserDisplayNamesEnriched(
  db: SqliteQuery,
  channelId: string,
): Map<string, string> {
  const map = loadSlackUserDisplayNames(db);
  const seenUserIds = new Set<string>();

  const rows = db.prepare(CHANNEL_MESSAGE_USER_LABELS_SQL).all({
    channelId,
  }) as Array<{
    user_id: string;
    text: string | null;
    display_name: string | null;
    real_name: string | null;
    profile_name: string | null;
  }>;

  for (const row of rows) {
    const id = row.user_id.trim().toUpperCase();
    seenUserIds.add(id);
    mergeSlackUserLabel(
      map,
      id,
      composeSlackUserLabel({
        userId: id,
        realName: row.real_name,
        displayName: row.display_name,
        profileName: row.profile_name,
      }),
    );
    if (row.text) {
      for (const [mentionId, mentionLabel] of extractSlackMentionLabelsFromText(row.text)) {
        seenUserIds.add(mentionId);
        mergeSlackUserLabel(map, mentionId, mentionLabel);
      }
    }
  }

  const unresolvedIds = [...seenUserIds].filter((id) => {
    const label = map.get(id);
    return !label || slackLabelIsUnresolvedId(label, id);
  });
  const emails = lookupEmailsForSlackUsers(db, unresolvedIds);
  for (const id of unresolvedIds) {
    const email = emails.get(id);
    if (email) map.set(id, email);
  }

  return map;
}

/** Resolve a stored reporter field that may be a Slack id or mention token. */
export function resolveSlackUserReference(
  value: string,
  slackDisplayNames: Map<string, string>,
): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;

  const mentionWithLabel = trimmed.match(/^<@(U[A-Z0-9]+)\|([^>]+)>$/i);
  if (mentionWithLabel?.[2]?.trim()) return mentionWithLabel[2].trim();

  const slackUserId = extractSlackUserIdFromReference(trimmed);
  if (slackUserId) {
    const label = slackDisplayNames.get(slackUserId);
    if (label && !slackLabelIsUnresolvedId(label, slackUserId)) return label;
  }

  return trimmed;
}

/** Prefer Slack profile name, then email, then raw Slack user id. */
export function formatSlackMemberLabel(input: {
  slackUserId: string;
  email: string | null;
  slackDisplayNames: Map<string, string>;
}): string {
  const id = input.slackUserId.trim().toUpperCase();
  const fromSlack = input.slackDisplayNames.get(id);
  if (fromSlack && !slackLabelIsUnresolvedId(fromSlack, id)) return fromSlack;
  if (input.email) return input.email;
  return id;
}
