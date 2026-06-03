import "server-only";

import { parseMentorshipPodCoachingSavedPayload } from "@/lib/mentorship-pod-coaching-saved";
import type { MentorshipPodCoachingSavedPayload } from "@/lib/mentorship-pod-coaching-types";

export function loadPodCoachingSavedPayload(
  reportJson: unknown,
): MentorshipPodCoachingSavedPayload | null {
  return parseMentorshipPodCoachingSavedPayload(reportJson);
}
