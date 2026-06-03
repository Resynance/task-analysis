/** Client-safe types for fleet-wide cross-pod mentorship analysis. */

import type { PodCoachingPriorityItem } from "@/lib/mentorship-pod-coaching-types";

export type CrossPodMentorSpotlight = {
  personLabel: string;
  podName: string;
  observation: string;
};

export type MentorshipCrossPodStoredResult = {
  overview: string;
  successfulPodPatterns: string[];
  strugglingPodGaps: string[];
  crossPodRecommendations: PodCoachingPriorityItem[];
  mentorSpotlights: CrossPodMentorSpotlight[];
  slackHighlights: string[];
  dataNote: string;
};

export type MentorshipCrossPodSavedPayload = {
  version: 1;
  savedAt: string;
  podCount: number;
  podsWithGeneratedCoaching: number;
  additionalContextPresent: boolean;
  result: MentorshipCrossPodStoredResult;
};
