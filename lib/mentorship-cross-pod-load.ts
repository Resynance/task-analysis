import "server-only";

import { parseMentorshipCrossPodSavedPayload } from "@/lib/mentorship-cross-pod-saved";
import type { MentorshipCrossPodSavedPayload } from "@/lib/mentorship-cross-pod-types";

export function loadCrossPodAnalysisSavedPayload(
  reportJson: unknown,
): MentorshipCrossPodSavedPayload | null {
  return parseMentorshipCrossPodSavedPayload(reportJson);
}
