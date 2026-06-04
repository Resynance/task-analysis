import "server-only";

import { loadOffboardingQaFeedbackConflictsAnalysis } from "@/lib/offboarding-qa-feedback-conflicts-store";
import type { OffboardingQaFeedbackConflictsPdfInput } from "@/lib/offboarding-qa-feedback-conflicts-pdf";
import { fetchOffboardingQaFeedbackConflicts } from "@/lib/offboarding-review-qa-feedback-conflicts";

export async function loadOffboardingQaFeedbackConflictsPdfInput(input: {
  userId: string;
  displayName: string | null;
  email: string | null;
  cookie: string | null;
}): Promise<OffboardingQaFeedbackConflictsPdfInput> {
  const analysis = loadOffboardingQaFeedbackConflictsAnalysis({
    userId: input.userId,
    email: input.email,
  });
  if (!analysis) {
    throw new Error("No conflicts analysis found. Run the potential conflicts report first.");
  }

  const cookie = input.cookie?.trim() ?? "";
  if (!cookie) {
    throw new Error("Fleet session cookie is required to load task data for the PDF.");
  }

  const fetchResult = await fetchOffboardingQaFeedbackConflicts({
    cookie,
    userId: input.userId,
    displayName: input.displayName,
    email: input.email,
  });

  return {
    generatedAtIso: new Date().toISOString(),
    fetchedAtIso: fetchResult.fetchedAtIso,
    user: {
      userId: input.userId,
      displayName: input.displayName ?? input.userId,
      email: input.email,
    },
    cases: fetchResult.cases,
    analysis,
  };
}
