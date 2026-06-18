import "server-only";

import {
  fetchFleetTaskFlagsForStatus,
  resolveFleetTaskFlag,
} from "@/lib/fleet-task-flags-api";
import { refreshSeniorReviewFlagsFromFleet } from "@/lib/senior-review-flags";
import { loadSeniorReviewFlagsFleetConfig } from "@/lib/senior-review-flags-config";
import {
  normalizeSeniorReviewFlagRow,
  seniorReviewWriterStorageKey,
} from "@/lib/senior-review-flags-shared";
import type { SeniorReviewFlagRow } from "@/lib/senior-review-flags-types";

export const OFFBOARDING_THREAD_EXISTS_FLAG_NOTE =
  "offboarding thread exists for user";

export type OffboardingThreadFlagConfirmUser = {
  userId: string | null;
  email: string | null;
};

export type OffboardingThreadFlagConfirmResult = {
  confirmedCount: number;
  skippedNoPendingCount: number;
  failed: Array<{ flagId: string; error: string }>;
  refreshedSnapshot: boolean;
  error: string | null;
};

function pendingFlagsForUser(
  pendingFlags: SeniorReviewFlagRow[],
  user: OffboardingThreadFlagConfirmUser,
): SeniorReviewFlagRow[] {
  const userKey = seniorReviewWriterStorageKey({
    id: user.userId,
    email: user.email,
  });
  if (!userKey) return [];

  return pendingFlags.filter(
    (flag) => seniorReviewWriterStorageKey(flag.task.creator) === userKey,
  );
}

export async function confirmPendingSeniorReviewFlagsForOffboardingThreadUsers(input: {
  cookie: string;
  usersWithThreads: OffboardingThreadFlagConfirmUser[];
}): Promise<OffboardingThreadFlagConfirmResult> {
  const usersWithThreads = input.usersWithThreads.filter(
    (user) => user.userId?.trim() || user.email?.trim(),
  );
  if (usersWithThreads.length === 0) {
    return {
      confirmedCount: 0,
      skippedNoPendingCount: 0,
      failed: [],
      refreshedSnapshot: false,
      error: null,
    };
  }

  const config = loadSeniorReviewFlagsFleetConfig();
  const pendingBucket = await fetchFleetTaskFlagsForStatus({
    cookie: input.cookie,
    dashboardOrigin: config.dashboardOrigin,
    teamIds: config.teamIds,
    status: "pending",
  });

  const pendingFlags = pendingBucket.flags
    .map((raw) => normalizeSeniorReviewFlagRow(raw, "pending"))
    .filter((flag): flag is SeniorReviewFlagRow => flag != null);

  const flagsToConfirm: SeniorReviewFlagRow[] = [];
  let skippedNoPendingCount = 0;

  for (const user of usersWithThreads) {
    const matches = pendingFlagsForUser(pendingFlags, user);
    if (matches.length === 0) {
      skippedNoPendingCount += 1;
      continue;
    }
    for (const flag of matches) {
      if (!flagsToConfirm.some((row) => row.id === flag.id)) {
        flagsToConfirm.push(flag);
      }
    }
  }

  if (flagsToConfirm.length === 0) {
    return {
      confirmedCount: 0,
      skippedNoPendingCount,
      failed: [],
      refreshedSnapshot: false,
      error: null,
    };
  }

  const failed: Array<{ flagId: string; error: string }> = [];
  let confirmedCount = 0;

  for (const flag of flagsToConfirm) {
    try {
      await resolveFleetTaskFlag({
        cookie: input.cookie,
        dashboardOrigin: config.dashboardOrigin,
        flagId: flag.id,
        resolution: "confirmed",
        note: OFFBOARDING_THREAD_EXISTS_FLAG_NOTE,
      });
      confirmedCount += 1;
    } catch (error) {
      failed.push({
        flagId: flag.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  let refreshedSnapshot = false;
  if (confirmedCount > 0) {
    try {
      await refreshSeniorReviewFlagsFromFleet({ cookie: input.cookie });
      refreshedSnapshot = true;
    } catch (error) {
      return {
        confirmedCount,
        skippedNoPendingCount,
        failed,
        refreshedSnapshot: false,
        error:
          error instanceof Error
            ? error.message
            : "Confirmed flags but failed to refresh local senior review snapshot.",
      };
    }
  }

  return {
    confirmedCount,
    skippedNoPendingCount,
    failed,
    refreshedSnapshot,
    error: null,
  };
}
