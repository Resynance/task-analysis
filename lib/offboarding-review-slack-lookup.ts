import {
  openOffboardingReviewSlackDb,
  resolveOffboardingReviewSlackChannelInDb,
  resolveOffboardingReviewSlackSqlitePath,
} from "@/lib/offboarding-review-slackdump";
import {
  slackThreadTsToIso,
} from "@/lib/offboarding-review-thread-action";
import {
  findOffboardingSlackThreadForUser,
  type OffboardingSlackThreadSearchInput,
} from "@/lib/offboarding-review-slack-thread-search";
import {
  upsertOffboardingResultSnapshot,
  type OffboardingReviewResultSnapshot,
} from "@/lib/offboarding-review";
import type { OffboardingReviewSlackThreadSnapshot } from "@/lib/offboarding-review-shared";
import { queryChannelMessagesWithText } from "@/lib/weekly-slack-summary-messages";

export type OffboardingSlackThreadLookupInput = OffboardingSlackThreadSearchInput & {
  userId: string | null;
  email: string | null;
};

function toSlackThreadSnapshot(
  match: ReturnType<typeof findOffboardingSlackThreadForUser>,
  checkedAtIso: string,
  error: string | null,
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

    const messages = queryChannelMessagesWithText(db, channel.channelId);
    const match = findOffboardingSlackThreadForUser(
      messages,
      {
        matchedDisplayName: input.matchedDisplayName,
        csvName: input.csvName,
        csvEmail: input.csvEmail,
      },
      { channelId: channel.channelId },
    );
    return toSlackThreadSnapshot(match, checkedAtIso, null);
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

    const messages = queryChannelMessagesWithText(db, channel.channelId);

    for (const user of users) {
      const match = findOffboardingSlackThreadForUser(
        messages,
        {
          matchedDisplayName: user.matchedDisplayName,
          csvName: user.csvName,
          csvEmail: user.csvEmail,
        },
        { channelId: channel.channelId },
      );
      const snapshot = toSlackThreadSnapshot(match, checkedAtIso, null);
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
