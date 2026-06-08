import type { PrismaClient } from "@/generated/prisma/client";
import { uniqueRelevantTaskIds } from "@/lib/offboarding-review-flagged-authenticity-tasks";
import { resolveRelevantTaskIdsFromOffboardingStore } from "@/lib/offboarding-review-relevant-task-ids-store";

export async function resolveOffboardingReportRelevantTaskIds(
  _prisma: PrismaClient,
  input: {
    userId: string;
    email: string | null;
    relevantTaskIds?: string[];
    roster?: "task_writers" | "qa_feedback";
  },
): Promise<string[]> {
  const fromRequest = uniqueRelevantTaskIds(input.relevantTaskIds ?? []);
  if (fromRequest.length > 0) return fromRequest;

  return resolveRelevantTaskIdsFromOffboardingStore({
    userId: input.userId,
    email: input.email,
    roster: input.roster,
  });
}
