import "server-only";

import { statSync } from "node:fs";
import {
  messageLooksLikeAlert,
  parseFlaggedWritersFromChannelMessages,
  type ParsedFlaggedIdentity,
} from "@/lib/writer-quality-analysis-parse";
import { WRITER_QUALITY_ALERTS_CHANNEL_NAME } from "@/lib/writer-quality-analysis-channel";
import { lookupEmailsForSlackUsers } from "@/lib/mentorship-slack-engagement";
import {
  loadSlackUserDisplayNamesEnriched,
  slackLabelIsUnresolvedId,
} from "@/lib/mentorship-slack-users";
import { queryWriterQualityAlertChannelMessages } from "@/lib/writer-quality-analysis-messages";
import {
  openWriterQualityAnalysisDb,
  resolveWriterQualityAlertsChannelInDb,
  resolveWriterQualityAnalysisSqlitePath,
} from "@/lib/writer-quality-analysis-slackdump";
import { encodeUserKeyForPath } from "@/lib/users-directory-keys";
import { loadUserLookupProfiles, type UserLookupProfile } from "@/lib/users-lookup";
import type { WriterQualityFlaggedWriter } from "@/lib/writer-quality-analysis-types";
import { WRITER_QUALITY_ANALYSIS_WINDOW_DAYS } from "@/lib/writer-quality-analysis-channel";

export type WriterQualitySlackLoadResult =
  | {
      ok: true;
      sqlitePath: string;
      channelName: string;
      windowDays: number;
      windowStartIso: string;
      windowEndIso: string;
      generatedAtIso: string;
      archiveUpdatedAtIso: string | null;
      messageCountInWindow: number;
      alertMessageCount: number;
      flaggedWriters: WriterQualityFlaggedWriter[];
      unmatchedFlagCount: number;
    }
  | { ok: false; error: string; sqlitePath: string | null };

function resolveProfile(
  parsed: ParsedFlaggedIdentity,
  profiles: UserLookupProfile[],
  slackLabels: Map<string, string>,
  slackEmails: Map<string, string>,
): {
  displayLabel: string;
  email: string | null;
  userId: string | null;
  userKey: string | null;
  encodedUserKey: string | null;
  matchedInUsersJson: boolean;
} {
  if (parsed.email) {
    const byEmail = profiles.find(
      (p) => p.email?.toLowerCase() === parsed.email!.toLowerCase(),
    );
    if (byEmail) {
      const userKey = `id:${byEmail.id.toLowerCase()}`;
      return {
        displayLabel: byEmail.fullName,
        email: byEmail.email,
        userId: byEmail.id,
        userKey,
        encodedUserKey: encodeUserKeyForPath(userKey),
        matchedInUsersJson: true,
      };
    }
    const userKey = `email:${parsed.email}`;
    return {
      displayLabel: parsed.email,
      email: parsed.email,
      userId: null,
      userKey,
      encodedUserKey: encodeUserKeyForPath(userKey),
      matchedInUsersJson: false,
    };
  }

  if (parsed.fleetUserId) {
    const byId = profiles.find(
      (p) => p.id.toLowerCase() === parsed.fleetUserId!.toLowerCase(),
    );
    const userKey = `id:${parsed.fleetUserId.toLowerCase()}`;
    return {
      displayLabel: byId?.fullName ?? parsed.fleetUserId,
      email: byId?.email ?? null,
      userId: parsed.fleetUserId,
      userKey,
      encodedUserKey: encodeUserKeyForPath(userKey),
      matchedInUsersJson: Boolean(byId),
    };
  }

  if (parsed.nameHint) {
    const hint = parsed.nameHint.toLowerCase();
    const byName = profiles.find(
      (p) => p.fullName.trim().toLowerCase() === hint,
    );
    if (byName) {
      const userKey = `id:${byName.id.toLowerCase()}`;
      return {
        displayLabel: byName.fullName,
        email: byName.email,
        userId: byName.id,
        userKey,
        encodedUserKey: encodeUserKeyForPath(userKey),
        matchedInUsersJson: true,
      };
    }
    const userKey = `name:${parsed.nameHint}`;
    return {
      displayLabel: parsed.nameHint,
      email: null,
      userId: null,
      userKey,
      encodedUserKey: encodeUserKeyForPath(userKey),
      matchedInUsersJson: false,
    };
  }

  if (parsed.slackUserId) {
    const slackId = parsed.slackUserId.trim().toUpperCase();
    const slackEmail = slackEmails.get(slackId) ?? null;
    if (slackEmail) {
      const byEmail = profiles.find(
        (p) => p.email?.toLowerCase() === slackEmail.toLowerCase(),
      );
      if (byEmail) {
        const userKey = `id:${byEmail.id.toLowerCase()}`;
        return {
          displayLabel: byEmail.fullName,
          email: byEmail.email,
          userId: byEmail.id,
          userKey,
          encodedUserKey: encodeUserKeyForPath(userKey),
          matchedInUsersJson: true,
        };
      }
    }

    const slackLabel = slackLabels.get(slackId);
    const displayLabel =
      slackLabel && !slackLabelIsUnresolvedId(slackLabel, slackId)
        ? slackLabel
        : slackId;
    const userKey = `slack:${slackId}`;
    return {
      displayLabel,
      email: slackEmail,
      userId: null,
      userKey,
      encodedUserKey: encodeUserKeyForPath(userKey),
      matchedInUsersJson: false,
    };
  }

  return {
    displayLabel: "Unknown",
    email: null,
    userId: null,
    userKey: null,
    encodedUserKey: null,
    matchedInUsersJson: false,
  };
}

function parsedFlagToWriter(
  flag: ParsedFlaggedIdentity,
  profiles: UserLookupProfile[],
  slackLabels: Map<string, string>,
  slackEmails: Map<string, string>,
): WriterQualityFlaggedWriter {
  const resolved = resolveProfile(flag, profiles, slackLabels, slackEmails);
  const slackMentions = flag.slackUserIds
    .map((id) => {
      const label = slackLabels.get(id);
      return label && !slackLabelIsUnresolvedId(label, id) ? label : id;
    })
    .filter(Boolean);

  return {
    key: flag.key,
    displayLabel: resolved.displayLabel,
    email: resolved.email,
    userId: resolved.userId,
    userKey: resolved.userKey,
    encodedUserKey: resolved.encodedUserKey,
    matchedInUsersJson: resolved.matchedInUsersJson,
    flagCount: flag.events.length,
    latestFlagIso: flag.events[0]?.tsIso ?? null,
    slackMentions,
    flagEvents: flag.events.map((e) => ({
      tsIso: e.tsIso,
      textExcerpt: e.textExcerpt,
    })),
    tasksLast7Days: [],
    taskCountLast7Days: 0,
  };
}

export async function loadWriterQualitySlackFlaggedWriters(options?: {
  windowDays?: number;
  now?: Date;
}): Promise<WriterQualitySlackLoadResult> {
  const windowDays = options?.windowDays ?? WRITER_QUALITY_ANALYSIS_WINDOW_DAYS;
  const now = options?.now ?? new Date();
  const windowEnd = now;
  const windowStart = new Date(now.getTime() - windowDays * 86400000);
  const sinceSec = windowStart.getTime() / 1000;
  const untilSec = windowEnd.getTime() / 1000;

  const sqlitePath = resolveWriterQualityAnalysisSqlitePath();
  if (!sqlitePath) {
    return {
      ok: false,
      error: `No slackdump archive found. Run \`npm run writer-quality-analysis:fetch\` to archive #${WRITER_QUALITY_ALERTS_CHANNEL_NAME}, or set SLACKDUMP_SQLITE_PATH.`,
      sqlitePath: null,
    };
  }

  let archiveUpdatedAtIso: string | null = null;
  try {
    archiveUpdatedAtIso = statSync(sqlitePath).mtime.toISOString();
  } catch {
    archiveUpdatedAtIso = null;
  }

  const db = openWriterQualityAnalysisDb(sqlitePath);
  try {
    const channel = resolveWriterQualityAlertsChannelInDb(db);
    if (!channel) {
      return {
        ok: false,
        error: `Channel #${WRITER_QUALITY_ALERTS_CHANNEL_NAME} is not in the archive at ${sqlitePath}. Run \`npm run writer-quality-analysis:fetch\`.`,
        sqlitePath,
      };
    }

    const slackLabels = loadSlackUserDisplayNamesEnriched(db, channel.channelId);
    const messages = queryWriterQualityAlertChannelMessages(
      db,
      channel.channelId,
    );
    const messagesInWindow = messages.filter(
      (m) => m.ts >= sinceSec && m.ts <= untilSec,
    );

    const parsedFlags = parseFlaggedWritersFromChannelMessages(messages, {
      sinceSec,
      untilSec,
    });

    const profiles = loadUserLookupProfiles();
    const slackIds = [
      ...new Set(parsedFlags.flatMap((flag) => flag.slackUserIds)),
    ];
    const slackEmails = lookupEmailsForSlackUsers(db, slackIds);
    const flaggedWriters: WriterQualityFlaggedWriter[] = [];
    let unmatchedFlagCount = 0;

    for (const flag of parsedFlags) {
      const writer = parsedFlagToWriter(flag, profiles, slackLabels, slackEmails);
      if (!writer.matchedInUsersJson && !writer.userId) {
        unmatchedFlagCount += 1;
      }
      flaggedWriters.push(writer);
    }

    const alertMessageCount = messagesInWindow.filter((m) =>
      messageLooksLikeAlert(m.text),
    ).length;

    return {
      ok: true,
      sqlitePath,
      channelName: channel.channelName,
      windowDays,
      windowStartIso: windowStart.toISOString(),
      windowEndIso: windowEnd.toISOString(),
      generatedAtIso: now.toISOString(),
      archiveUpdatedAtIso,
      messageCountInWindow: messagesInWindow.length,
      alertMessageCount,
      flaggedWriters,
      unmatchedFlagCount,
    };
  } finally {
    db.close();
  }
}
