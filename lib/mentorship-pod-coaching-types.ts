/** Client-safe types for pod coaching (no zod / server imports). */

export type PodCoachingPriorityItem = {
  theme: string;
  observation: string;
  example?: string;
  coachingActions: string[];
};

export type MentorshipPodCoachingSpotlight = {
  menteeLabel: string;
  observation: string;
};

export type MentorshipPodCoachingStoredResult = {
  overview: string;
  strengths: string[];
  coachingPriorities: PodCoachingPriorityItem[];
  menteeSpotlights?: MentorshipPodCoachingSpotlight[];
  dataNote: string;
};

export type MentorshipPodCoachingSavedPayload = {
  version: 1;
  savedAt: string;
  podName: string;
  additionalContextPresent: boolean;
  result: MentorshipPodCoachingStoredResult;
};
