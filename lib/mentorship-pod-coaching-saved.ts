import "server-only";

import { z } from "zod";
import { mentorshipPodCoachingStoredResultSchema } from "@/lib/mentorship-pod-coaching-analysis";
import type {
  MentorshipPodCoachingSavedPayload,
  MentorshipPodCoachingStoredResult,
} from "@/lib/mentorship-pod-coaching-types";

export type { MentorshipPodCoachingSavedPayload } from "@/lib/mentorship-pod-coaching-types";

export const mentorshipPodCoachingSavedPayloadSchema = z.object({
  version: z.literal(1),
  savedAt: z.string(),
  podName: z.string(),
  additionalContextPresent: z.boolean(),
  result: mentorshipPodCoachingStoredResultSchema,
});

export function parseMentorshipPodCoachingSavedPayload(
  json: unknown,
): MentorshipPodCoachingSavedPayload | null {
  const r = mentorshipPodCoachingSavedPayloadSchema.safeParse(json);
  return r.success ? r.data : null;
}

export function buildMentorshipPodCoachingSavedPayload(input: {
  podName: string;
  additionalContextPresent: boolean;
  result: MentorshipPodCoachingStoredResult;
}): MentorshipPodCoachingSavedPayload {
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    podName: input.podName,
    additionalContextPresent: input.additionalContextPresent,
    result: input.result,
  };
}
