import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { loadOffboardingReviewDashboard } from "@/lib/offboarding-review";
import type {
  SeniorReviewFlagsOffboardingPresence,
  SeniorReviewFlagsOffboardingPresenceSlice,
} from "@/lib/senior-review-flags-types";

function presenceSliceFromDashboard(
  users: Awaited<ReturnType<typeof loadOffboardingReviewDashboard>>["users"],
): SeniorReviewFlagsOffboardingPresenceSlice {
  return {
    userIds: [
      ...new Set(
        users
          .map((user) => user.userId?.trim())
          .filter((id): id is string => Boolean(id)),
      ),
    ],
    emails: [
      ...new Set(
        users
          .map((user) => user.csvEmail?.trim().toLowerCase())
          .filter((email): email is string => Boolean(email)),
      ),
    ],
  };
}

export async function loadSeniorReviewFlagsOffboardingPresence(
  prisma: PrismaClient,
): Promise<SeniorReviewFlagsOffboardingPresence> {
  const [taskWriters, qaFeedback] = await Promise.all([
    loadOffboardingReviewDashboard(prisma, { roster: "task_writers" }),
    loadOffboardingReviewDashboard(prisma, { roster: "qa_feedback" }),
  ]);

  return {
    task_writers: presenceSliceFromDashboard(taskWriters.users),
    qa_feedback: presenceSliceFromDashboard(qaFeedback.users),
  };
}
