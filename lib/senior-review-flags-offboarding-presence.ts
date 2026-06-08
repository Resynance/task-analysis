import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { loadSeniorReviewFlagsOffboardingPresenceLight } from "@/lib/offboarding-review-relevant-task-ids-store";
import type { SeniorReviewFlagsOffboardingPresence } from "@/lib/senior-review-flags-types";

export async function loadSeniorReviewFlagsOffboardingPresence(
  _prisma: PrismaClient,
): Promise<SeniorReviewFlagsOffboardingPresence> {
  return loadSeniorReviewFlagsOffboardingPresenceLight();
}
