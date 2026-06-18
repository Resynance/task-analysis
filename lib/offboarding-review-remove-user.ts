import "server-only";

import type { OffboardingReviewRoster } from "@/lib/offboarding-review-roster";
import {
  removeOffboardingReviewAddedUser,
} from "@/lib/offboarding-review-added-users";
import {
  appendOffboardingReviewRemovedUser,
} from "@/lib/offboarding-review-removed-users";

export async function removeOffboardingReviewUserFromDashboard(input: {
  roster: OffboardingReviewRoster;
  userId: string | null;
  email: string | null;
}): Promise<{ removedFromAddedUsers: boolean; excludedFromCsv: boolean }> {
  const userId = input.userId?.trim() || null;
  const email = input.email?.trim().toLowerCase() || null;
  if (!userId && !email) {
    throw new Error("userId or email is required to remove a user from the dashboard.");
  }

  const removedFromAddedUsers = await removeOffboardingReviewAddedUser(
    { userId, email },
    input.roster,
  );
  await appendOffboardingReviewRemovedUser({ userId, email }, input.roster);

  return {
    removedFromAddedUsers,
    excludedFromCsv: true,
  };
}
