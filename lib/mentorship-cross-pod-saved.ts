import "server-only";

import { z } from "zod";
import { mentorshipCrossPodStoredResultSchema } from "@/lib/mentorship-cross-pod-analysis";
import type {
  MentorshipCrossPodSavedPayload,
  MentorshipCrossPodStoredResult,
} from "@/lib/mentorship-cross-pod-types";

export type { MentorshipCrossPodSavedPayload } from "@/lib/mentorship-cross-pod-types";

export const mentorshipCrossPodSavedPayloadSchema = z.object({
  version: z.literal(1),
  savedAt: z.string(),
  podCount: z.number().int().nonnegative(),
  podsWithGeneratedCoaching: z.number().int().nonnegative(),
  additionalContextPresent: z.boolean(),
  result: mentorshipCrossPodStoredResultSchema,
});

export function parseMentorshipCrossPodSavedPayload(
  json: unknown,
): MentorshipCrossPodSavedPayload | null {
  const r = mentorshipCrossPodSavedPayloadSchema.safeParse(json);
  return r.success ? r.data : null;
}

export function buildMentorshipCrossPodSavedPayload(input: {
  podCount: number;
  podsWithGeneratedCoaching: number;
  additionalContextPresent: boolean;
  result: MentorshipCrossPodStoredResult;
}): MentorshipCrossPodSavedPayload {
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    podCount: input.podCount,
    podsWithGeneratedCoaching: input.podsWithGeneratedCoaching,
    additionalContextPresent: input.additionalContextPresent,
    result: input.result,
  };
}
