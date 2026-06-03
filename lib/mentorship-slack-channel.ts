import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";
import {
  knownMentorshipChannelIdForSlug,
  knownMentorshipChannelNameForSlug,
  mentoringChannelSlug,
  podSlugFromPodName,
} from "@/lib/mentorship-slack-channels";

/** `(C…)` / `(W…)` at end of description (legacy import format). */
const SLACK_CHANNEL_ID_AT_END_RE = /\(([CW][A-Z0-9]+)\)\s*$/;

/** Any Slack channel id parenthesized in description. */
const SLACK_CHANNEL_ID_ANYWHERE_RE = /\(([CW][A-Z0-9]{8,})\)/;

const SLACK_CHANNEL_NAME_IN_DESCRIPTION_RE = /#([a-z0-9][a-z0-9_-]*)/i;

const CHANNEL_BY_ID_SQL = `
SELECT c.ID AS channel_id, c.NAME AS channel_name
FROM CHANNEL c
INNER JOIN (
  SELECT ID AS channel_id, MAX(CHUNK_ID) AS mx FROM CHANNEL GROUP BY ID
) lc ON c.ID = lc.channel_id AND c.CHUNK_ID = lc.mx
WHERE c.ID = @id
LIMIT 1
`;

const CHANNEL_BY_NAME_SQL = `
SELECT c.ID AS channel_id, c.NAME AS channel_name
FROM CHANNEL c
INNER JOIN (
  SELECT ID AS channel_id, MAX(CHUNK_ID) AS mx
  FROM CHANNEL
  GROUP BY ID
) lc ON c.ID = lc.channel_id AND c.CHUNK_ID = lc.mx
WHERE LOWER(TRIM(COALESCE(c.NAME, ''))) = LOWER(TRIM(@name))
LIMIT 1
`;

const MENTORING_CHANNELS_SQL = `
SELECT c.ID AS channel_id, c.NAME AS channel_name
FROM CHANNEL c
INNER JOIN (
  SELECT ID AS channel_id, MAX(CHUNK_ID) AS mx
  FROM CHANNEL
  GROUP BY ID
) lc ON c.ID = lc.channel_id AND c.CHUNK_ID = lc.mx
WHERE LOWER(TRIM(COALESCE(c.NAME, ''))) LIKE 'ext-fleet-mentoring%'
ORDER BY c.NAME ASC
`;

/** Parse Slack channel id from import description: `Slack channel #name (C…)`. */
export function parseSlackChannelIdFromPodDescription(
  description: string | null | undefined,
): string | null {
  if (!description?.trim()) return null;
  const trimmed = description.trim();
  const end = trimmed.match(SLACK_CHANNEL_ID_AT_END_RE);
  if (end?.[1]) return end[1].trim();
  const any = trimmed.match(SLACK_CHANNEL_ID_ANYWHERE_RE);
  return any?.[1]?.trim() ?? null;
}

export function parseSlackChannelNameFromPodDescription(
  description: string | null | undefined,
): string | null {
  if (!description?.trim()) return null;
  const m = description.trim().match(SLACK_CHANNEL_NAME_IN_DESCRIPTION_RE);
  return m?.[1]?.trim() ?? null;
}

function lookupChannelById(
  db: SqliteQuery,
  channelId: string,
): { channelId: string; channelName: string } | null {
  const row = db.prepare(CHANNEL_BY_ID_SQL).all({ id: channelId }) as Array<{
    channel_id: string;
    channel_name: string | null;
  }>;
  if (!row[0]) return null;
  return {
    channelId: row[0].channel_id,
    channelName: row[0].channel_name?.trim() || channelId,
  };
}

function lookupChannelByExactName(
  db: SqliteQuery,
  channelName: string,
): { channelId: string; channelName: string } | null {
  const row = db.prepare(CHANNEL_BY_NAME_SQL).all({
    name: channelName.trim(),
  }) as Array<{ channel_id: string; channel_name: string | null }>;
  if (!row[0]) return null;
  return {
    channelId: row[0].channel_id,
    channelName: row[0].channel_name?.trim() || channelName,
  };
}

function listMentoringChannels(
  db: SqliteQuery,
): Array<{ channelId: string; channelName: string }> {
  const rows = db.prepare(MENTORING_CHANNELS_SQL).all() as Array<{
    channel_id: string;
    channel_name: string | null;
  }>;
  return rows
    .filter((r) => r.channel_id?.trim())
    .map((r) => ({
      channelId: r.channel_id,
      channelName: r.channel_name?.trim() || r.channel_id,
    }));
}

function resolveChannelByPodSlug(
  db: SqliteQuery,
  podName: string,
): { channelId: string; channelName: string } | null {
  const slug = podSlugFromPodName(podName);
  if (!slug) return null;

  const knownName = knownMentorshipChannelNameForSlug(slug);
  if (knownName) {
    const byName = lookupChannelByExactName(db, knownName);
    if (byName) return byName;
    const knownId = knownMentorshipChannelIdForSlug(slug);
    if (knownId) {
      const byId = lookupChannelById(db, knownId);
      if (byId) return byId;
      return { channelId: knownId, channelName: knownName };
    }
  }

  const channels = listMentoringChannels(db);
  const exactSlug = channels.filter(
    (c) => mentoringChannelSlug(c.channelName) === slug,
  );
  if (exactSlug.length === 1) {
    return exactSlug[0]!;
  }
  if (exactSlug.length > 1) {
    exactSlug.sort((a, b) => a.channelName.localeCompare(b.channelName));
    return exactSlug[0]!;
  }

  const contains = channels.filter((c) =>
    c.channelName.toLowerCase().includes(slug),
  );
  if (contains.length === 1) return contains[0]!;
  if (contains.length > 1) {
    contains.sort((a, b) => a.channelName.localeCompare(b.channelName));
    return contains[0]!;
  }

  const knownId = knownMentorshipChannelIdForSlug(slug);
  if (knownId && knownName) {
    return { channelId: knownId, channelName: knownName };
  }

  return null;
}

export function resolveSlackChannelForPod(
  db: SqliteQuery,
  podName: string,
  description: string | null | undefined,
): { channelId: string; channelName: string } | null {
  const channelIdFromDescription = parseSlackChannelIdFromPodDescription(description);
  const channelNameFromDescription =
    parseSlackChannelNameFromPodDescription(description);

  if (channelIdFromDescription) {
    const byId = lookupChannelById(db, channelIdFromDescription);
    if (byId) return byId;
    return {
      channelId: channelIdFromDescription,
      channelName:
        channelNameFromDescription ??
        knownMentorshipChannelNameForSlug(podSlugFromPodName(podName)) ??
        podName.trim(),
    };
  }

  const byExactName = lookupChannelByExactName(db, podName);
  if (byExactName) return byExactName;

  if (channelNameFromDescription) {
    const byDescName = lookupChannelByExactName(db, channelNameFromDescription);
    if (byDescName) return byDescName;
  }

  return resolveChannelByPodSlug(db, podName);
}
