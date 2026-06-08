import "server-only";

import { loadOffboardingFeedbackFollowThroughReportContext } from "@/lib/offboarding-feedback-follow-through-context-store";
import type { OffboardingFeedbackFollowThroughPdfInput } from "@/lib/offboarding-feedback-follow-through-pdf";
import { buildFeedbackFollowThroughReportContext } from "@/lib/offboarding-feedback-follow-through-report-context";
import { loadOffboardingRecentTasksFeedbackAnalysis } from "@/lib/offboarding-recent-tasks-feedback-analysis-store";
import { fetchOffboardingUserRecentTasksForFeedbackAnalysis } from "@/lib/offboarding-review-recent-tasks";

export function loadOffboardingFeedbackFollowThroughPdfInputSync(input: {
  userId: string;
  displayName: string | null;
  email: string | null;
}): OffboardingFeedbackFollowThroughPdfInput {
  const analysis = loadOffboardingRecentTasksFeedbackAnalysis({
    userId: input.userId,
    email: input.email,
  });
  if (!analysis) {
    throw new Error(
      "No feedback follow-through analysis found. Run the feedback follow-through report first.",
    );
  }

  return {
    generatedAtIso: new Date().toISOString(),
    user: {
      userId: input.userId,
      displayName: input.displayName?.trim() || input.email?.trim() || input.userId,
      email: input.email,
    },
    analysis,
    sourceContext: loadOffboardingFeedbackFollowThroughReportContext({
      userId: input.userId,
      email: input.email,
    }),
  };
}

export async function loadOffboardingFeedbackFollowThroughPdfInput(input: {
  userId: string;
  displayName: string | null;
  email: string | null;
  cookie?: string | null;
  relevantTaskIds?: string[];
}): Promise<OffboardingFeedbackFollowThroughPdfInput> {
  const analysis = loadOffboardingRecentTasksFeedbackAnalysis({
    userId: input.userId,
    email: input.email,
  });
  if (!analysis) {
    throw new Error(
      "No feedback follow-through analysis found. Run the feedback follow-through report first.",
    );
  }

  let sourceContext = loadOffboardingFeedbackFollowThroughReportContext({
    userId: input.userId,
    email: input.email,
  });

  if (!sourceContext && input.cookie?.trim()) {
    try {
      const loaded = await fetchOffboardingUserRecentTasksForFeedbackAnalysis({
        cookie: input.cookie.trim(),
        userId: input.userId,
        displayName: input.displayName,
        email: input.email,
        relevantTaskIds: input.relevantTaskIds,
      });
      if (loaded.tasks.length > 0) {
        sourceContext = buildFeedbackFollowThroughReportContext(loaded.tasks);
      }
    } catch {
      // Keep PDF export available without source context when Fleet is unavailable.
    }
  }

  return {
    generatedAtIso: new Date().toISOString(),
    user: {
      userId: input.userId,
      displayName: input.displayName?.trim() || input.email?.trim() || input.userId,
      email: input.email,
    },
    analysis,
    sourceContext,
  };
}
