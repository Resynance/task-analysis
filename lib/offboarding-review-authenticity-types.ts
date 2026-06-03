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

export type OffboardingPangramAuthenticityTask = UserTaskAuthenticityTaskResult & {
  pangram: OffboardingPangramTaskAnalysis;
};

export function offboardingPangramTaskAiScore(
  task: OffboardingPangramAuthenticityTask,
): number {
  return task.pangram.aiScorePercent;
}
