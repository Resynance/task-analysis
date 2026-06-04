import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import { fetchQaProvidedFeedbackConflictData } from "@/lib/offboarding-qa-feedback-conflicts-data";
import type { QaFeedbackConflictsFetchResult } from "@/lib/offboarding-qa-feedback-conflicts-types";
import { fleetExpertDashboardUrl } from "@/lib/offboarding-review-fleet-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";

export async function fetchOffboardingQaFeedbackConflicts(input: {
  cookie: string;
  userId: string;
  displayName?: string | null;
  email?: string | null;
}): Promise<QaFeedbackConflictsFetchResult> {
  const apiConfig = loadOffboardingFleetApiConfig();
  const config = toFleetSupabaseConfig(apiConfig);

  const accessToken = resolveFleetAccessToken({
    cookie: input.cookie,
    supabaseRef: apiConfig.supabaseRef,
    cookieOnly: true,
  });

  return fetchQaProvidedFeedbackConflictData(
    { config, accessToken },
    {
      userId: input.userId,
      displayName: input.displayName ?? null,
      email: input.email ?? null,
      teamId: apiConfig.teamId,
      fleetExpertUrl: fleetExpertDashboardUrl(input.userId),
    },
  );
}
