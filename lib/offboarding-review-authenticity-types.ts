import type { UserTaskAuthenticityTaskResult } from "@/lib/user-task-authenticity-types";

export type OffboardingPangramWindow = {
  text: string;
  label: string;
  aiAssistanceScore: number;
  confidence: string | null;
  startIndex?: number | null;
  endIndex?: number | null;
};

export type OffboardingPangramTaskAnalysis = {
  headline: string | null;
  predictionShort: string | null;
  prediction: string | null;
  fractionAi: number | null;
  fractionAiAssisted: number | null;
  fractionHuman: number | null;
  windows: OffboardingPangramWindow[];
  error: string | null;
  aiScorePercent: number;
  topWindows: OffboardingPangramWindow[];
};

/** Offboarding authenticity task — LLM review; optional legacy Pangram payload on cached reports. */
export type OffboardingAuthenticityTask = UserTaskAuthenticityTaskResult & {
  pangram?: OffboardingPangramTaskAnalysis;
};

/** @deprecated Use OffboardingAuthenticityTask */
export type OffboardingPangramAuthenticityTask = OffboardingAuthenticityTask;

export function offboardingPangramTaskAiScore(task: OffboardingAuthenticityTask): number {
  return task.pangram?.aiScorePercent ?? 0;
}
