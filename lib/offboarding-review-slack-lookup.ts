import {
  openOffboardingReviewSlackDb,
  resolveOffboardingReviewSlackChannelInDb,
  resolveOffboardingReviewSlackSqlitePath,
} from "@/lib/offboarding-review-slackdump";
import {
  offboardingSlackMessagesForThreadSearch,
  queryOffboardingSlackChannelMessages,
} from "@/lib/offboarding-review-slack-messages";
import {
  emptyOffboardingSlackReactionFlagSummary,
  extractOffboardingSlackReactionFlagsForThread,
} from "@/lib/offboarding-review-slack-reaction-flags";
import {
  slackThreadTsToIso,
} from "@/lib/offboarding-review-thread-action";
import {
  findOffboardingSlackThreadForUser,
  type OffboardingSlackThreadSearchInput,
} from "@/lib/offboarding-review-slack-thread-search";
import { loadSlackUserDisplayNamesEnriched, replaceSlackUserMentionsInText } from "@/lib/mentorship-slack-users";
import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";
import {
  upsertOffboardingResultSnapshot,
  type OffboardingReviewResultSnapshot,
} from "@/lib/offboarding-review";
import type { OffboardingReviewSlackThreadSnapshot } from "@/lib/offboarding-review-shared";

export type OffboardingSlackThreadLookupInput = OffboardingSlackThreadSearchInput & {
  userId: string | null;
  email: string | null;
};

function resolveSlackThreadMatchPreview<
  T extends { previewText: string },
>(match: T, slackDisplayNames: Map<string, string>): T {
  return {
    ...match,
    previewText: replaceSlackUserMentionsInText(match.previewText, slackDisplayNames),
  };
}

function toSlackThreadSnapshot(
  match: ReturnType<typeof findOffboardingSlackThreadForUser>,
  checkedAtIso: string,
  error: string | null,
  reactionFlags = emptyOffboardingSlackReactionFlagSummary(),
): OffboardingReviewSlackThreadSnapshot {
  if (error) {
    return {
      status: "failed",
      checkedAtIso,
      threadUrl: null,
      threadTs: null,
      threadCreatedAtIso: null,
      previewText: null,
      matchCount: 0,
      reactionFlags: emptyOffboardingSlackReactionFlagSummary(),
      error,
    };
  }
  if (!match) {
    return {
      status: "not_found",
      checkedAtIso,
      threadUrl: null,
      threadTs: null,
      threadCreatedAtIso: null,
      previewText: null,
      matchCount: 0,
      reactionFlags: emptyOffboardingSlackReactionFlagSummary(),
      error: null,
    };
  }
  return {
    status: "found",
    checkedAtIso,
    threadUrl: match.threadUrl,
    threadTs: match.threadTs,
    threadCreatedAtIso: slackThreadTsToIso(match.threadTs),
    previewText: match.previewText,
    matchCount: match.matchCount,
    reactionFlags,
    error: null,
  };
}

export async function lookupOffboardingSlackThreadForUser(
  input: OffboardingSlackThreadLookupInput,
): Promise<OffboardingReviewSlackThreadSnapshot> {
  const checkedAtIso = new Date().toISOString();
  const sqlitePath = resolveOffboardingReviewSlackSqlitePath();
  if (!sqlitePath) {
    return toSlackThreadSnapshot(
      null,
      checkedAtIso,
      "No slackdump archive found. Fetch #offboarding-task-designers first.",
    );
  }

  const db = openOffboardingReviewSlackDb(sqlitePath);
  try {
    const channel = resolveOffboardingReviewSlackChannelInDb(db);
    if (!channel) {
      return toSlackThreadSnapshot(
        null,
        checkedAtIso,
        `#offboarding-task-designers is not in the slackdump archive.`,
      );
    }

    const messages = queryOffboardingSlackChannelMessages(db, channel.channelId);
    const slackDisplayNames = loadSlackUserDisplayNamesEnriched(
      db as SqliteQuery,
      channel.channelId,
    );
    const searchRows = offboardingSlackMessagesForThreadSearch(messages);
    const match = findOffboardingSlackThreadForUser(
      searchRows,
      {
        matchedDisplayName: input.matchedDisplayName,
        csvName: input.csvName,
        csvEmail: input.csvEmail,
      },
      { channelId: channel.channelId },
    );
    const resolvedMatch = match
      ? resolveSlackThreadMatchPreview(match, slackDisplayNames)
      : null;
    const reactionFlags = resolvedMatch
      ? extractOffboardingSlackReactionFlagsForThread(messages, resolvedMatch.threadTs)
      : emptyOffboardingSlackReactionFlagSummary();
    return toSlackThreadSnapshot(resolvedMatch, checkedAtIso, null, reactionFlags);
  } finally {
    db.close();
  }
}

export async function lookupAndSaveOffboardingSlackThreadForUser(
  input: OffboardingSlackThreadLookupInput,
): Promise<OffboardingReviewSlackThreadSnapshot> {
  const snapshot = await lookupOffboardingSlackThreadForUser(input);
  if (input.userId || input.email) {
    await upsertOffboardingResultSnapshot(
      { userId: input.userId, email: input.email },
      (previous) => ({
        ...previous,
        slackThread: snapshot,
      }),
    );
  }
  return snapshot;
}

export async function lookupAndSaveOffboardingSlackThreadsForUsers(
  users: OffboardingSlackThreadLookupInput[],
): Promise<Record<string, OffboardingReviewSlackThreadSnapshot>> {
  const checkedAtIso = new Date().toISOString();
  const sqlitePath = resolveOffboardingReviewSlackSqlitePath();
  const out: Record<string, OffboardingReviewSlackThreadSnapshot> = {};

  if (!sqlitePath) {
    const errorSnapshot = toSlackThreadSnapshot(
      null,
      checkedAtIso,
      "No slackdump archive found. Fetch #offboarding-task-designers first.",
    );
    for (const user of users) {
      const key = user.userId ?? user.email ?? user.csvEmail ?? user.csvName ?? "unknown";
      out[key] = errorSnapshot;
      if (user.userId || user.email) {
        await upsertOffboardingResultSnapshot(
          { userId: user.userId, email: user.email },
          (previous) => ({ ...previous, slackThread: errorSnapshot }),
        );
      }
    }
    return out;
  }

  const db = openOffboardingReviewSlackDb(sqlitePath);
  try {
    const channel = resolveOffboardingReviewSlackChannelInDb(db);
    if (!channel) {
      const errorSnapshot = toSlackThreadSnapshot(
        null,
        checkedAtIso,
        `#offboarding-task-designers is not in the slackdump archive.`,
      );
      for (const user of users) {
        const key = user.userId ?? user.email ?? user.csvEmail ?? user.csvName ?? "unknown";
        out[key] = errorSnapshot;
        if (user.userId || user.email) {
          await upsertOffboardingResultSnapshot(
            { userId: user.userId, email: user.email },
            (previous) => ({ ...previous, slackThread: errorSnapshot }),
          );
        }
      }
      return out;
    }

    const messages = queryOffboardingSlackChannelMessages(db, channel.channelId);
    const slackDisplayNames = loadSlackUserDisplayNamesEnriched(
      db as SqliteQuery,
      channel.channelId,
    );
    const searchRows = offboardingSlackMessagesForThreadSearch(messages);

    for (const user of users) {
      const match = findOffboardingSlackThreadForUser(
        searchRows,
        {
          matchedDisplayName: user.matchedDisplayName,
          csvName: user.csvName,
          csvEmail: user.csvEmail,
        },
        { channelId: channel.channelId },
      );
      const resolvedMatch = match
        ? resolveSlackThreadMatchPreview(match, slackDisplayNames)
        : null;
      const reactionFlags = resolvedMatch
        ? extractOffboardingSlackReactionFlagsForThread(messages, resolvedMatch.threadTs)
        : emptyOffboardingSlackReactionFlagSummary();
      const snapshot = toSlackThreadSnapshot(resolvedMatch, checkedAtIso, null, reactionFlags);
      const key = user.userId ?? user.email ?? user.csvEmail ?? user.csvName ?? "unknown";
      out[key] = snapshot;
      if (user.userId || user.email) {
        await upsertOffboardingResultSnapshot(
          { userId: user.userId, email: user.email },
          (previous) => ({ ...previous, slackThread: snapshot }),
        );
      }
    }
  } finally {
    db.close();
  }

  return out;
}

export function mergeSlackThreadIntoSnapshot(
  previous: OffboardingReviewResultSnapshot,
  slackThread: OffboardingReviewSlackThreadSnapshot,
): OffboardingReviewResultSnapshot {
  return { ...previous, slackThread };
}
