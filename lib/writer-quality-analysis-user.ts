import "server-only";

import {
  formatUserKey,
  type ParsedUserKey,
} from "@/lib/users-directory-keys";
import { loadWriterQualitySlackFlaggedWriters } from "@/lib/writer-quality-analysis-slack";
import type { WriterQualityFlaggedWriter } from "@/lib/writer-quality-analysis-types";

export type WriterQualityUserFlagsOnProfile = {
  channelName: string;
  windowDays: number;
  windowStartIso: string;
  windowEndIso: string;
  archiveUpdatedAtIso: string | null;
  flagCount: number;
  latestFlagIso: string | null;
  flagEvents: Array<{ tsIso: string; textExcerpt: string }>;
  matchedInUsersJson: boolean;
};

/** Keys used to match a profile page to flagged-writer rows (id, email, name). */
export function writerQualityLookupKeysForUser(
  parsed: ParsedUserKey,
  options?: { contactEmail?: string | null },
): Set<string> {
  const keys = new Set<string>();
  keys.add(formatUserKey(parsed));
  if (parsed.kind === "id") {
    keys.add(`id:${parsed.value.toLowerCase()}`);
  }
  if (parsed.kind === "email") {
    keys.add(`email:${parsed.value.toLowerCase()}`);
  }
  if (parsed.kind === "name") {
    keys.add(`name:${parsed.value}`);
  }
  const email = options?.contactEmail?.trim().toLowerCase();
  if (email) keys.add(`email:${email}`);
  return keys;
}

export function writerQualityLookupKeysForFlag(
  writer: WriterQualityFlaggedWriter,
): Set<string> {
  const keys = new Set<string>();
  if (writer.userKey) keys.add(writer.userKey);
  if (writer.userId) keys.add(`id:${writer.userId.toLowerCase()}`);
  if (writer.email) keys.add(`email:${writer.email.toLowerCase()}`);
  return keys;
}

export function writerQualityFlagsMatchUser(
  writer: WriterQualityFlaggedWriter,
  userLookupKeys: Set<string>,
): boolean {
  const flagKeys = writerQualityLookupKeysForFlag(writer);
  for (const key of flagKeys) {
    if (userLookupKeys.has(key)) return true;
  }
  return false;
}

function mergeFlagWriters(
  writers: WriterQualityFlaggedWriter[],
  meta: {
    channelName: string;
    windowDays: number;
    windowStartIso: string;
    windowEndIso: string;
    archiveUpdatedAtIso: string | null;
  },
): WriterQualityUserFlagsOnProfile | null {
  if (writers.length === 0) return null;

  const events = writers
    .flatMap((w) => w.flagEvents)
    .sort((a, b) => Date.parse(b.tsIso) - Date.parse(a.tsIso));

  return {
    channelName: meta.channelName,
    windowDays: meta.windowDays,
    windowStartIso: meta.windowStartIso,
    windowEndIso: meta.windowEndIso,
    archiveUpdatedAtIso: meta.archiveUpdatedAtIso,
    flagCount: events.length,
    latestFlagIso: events[0]?.tsIso ?? null,
    flagEvents: events,
    matchedInUsersJson: writers.some((w) => w.matchedInUsersJson),
  };
}

export function findWriterQualityFlagsForUser(
  flaggedWriters: WriterQualityFlaggedWriter[],
  parsed: ParsedUserKey,
  options?: { contactEmail?: string | null },
): WriterQualityFlaggedWriter[] {
  const userKeys = writerQualityLookupKeysForUser(parsed, options);
  return flaggedWriters.filter((w) =>
    writerQualityFlagsMatchUser(w, userKeys),
  );
}

export async function loadWriterQualityFlagsForUserProfile(
  parsed: ParsedUserKey,
  options?: { contactEmail?: string | null },
): Promise<WriterQualityUserFlagsOnProfile | null> {
  const loaded = await loadWriterQualitySlackFlaggedWriters();
  if (!loaded.ok) return null;

  const matched = findWriterQualityFlagsForUser(
    loaded.flaggedWriters,
    parsed,
    options,
  );
  if (matched.length === 0) return null;

  return mergeFlagWriters(matched, {
    channelName: loaded.channelName,
    windowDays: loaded.windowDays,
    windowStartIso: loaded.windowStartIso,
    windowEndIso: loaded.windowEndIso,
    archiveUpdatedAtIso: loaded.archiveUpdatedAtIso,
  });
}
