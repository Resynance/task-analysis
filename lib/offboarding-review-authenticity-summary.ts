import type { OffboardingAuthenticityTask } from "@/lib/offboarding-review-authenticity-types";
import { offboardingPangramTaskAiScore } from "@/lib/offboarding-review-authenticity-types";

export { offboardingPangramTaskAiScore };

function taskLlmAiScore(task: OffboardingAuthenticityTask): number | null {
  if (task.llm?.ai_generated == null) return null;
  return task.llm.ai_generated;
}

/** Report score from OpenRouter LLM review (legacy Pangram on cached reports only). */
export function offboardingAuthenticityTaskAiScore(task: OffboardingAuthenticityTask): number {
  if (taskLlmAiScore(task) != null) return taskLlmAiScore(task)!;
  if (task.pangram) return offboardingPangramTaskAiScore(task);
  const aiSignal = task.signals.find((signal) => signal.kind === "ai_generated");
  return aiSignal?.score ?? 0;
}

export function summarizeOffboardingAuthenticity(
  tasks: OffboardingAuthenticityTask[],
  highProbabilityScore: number,
  llmSummary?: {
    overall_risk: "low" | "medium" | "high";
    rationale: string;
  } | null,
): {
  total: number;
  highRiskCount: number;
  maxAiScore: number | null;
  overallRisk: "low" | "medium" | "high";
  rationale: string;
} {
  const total = tasks.length;
  const scores = tasks.map(offboardingAuthenticityTaskAiScore);
  const maxAiScore = scores.length > 0 ? Math.max(...scores) : null;
  const highRiskCount = scores.filter((score) => score >= highProbabilityScore).length;
  const scoreBasedRisk =
    maxAiScore == null ? "low" : maxAiScore >= 70 ? "high" : maxAiScore >= 40 ? "medium" : "low";

  const rationale =
    llmSummary?.rationale?.trim() ||
    (total === 0
      ? "No QA-reviewed tasks with prompt text were available for authenticity analysis."
      : highRiskCount > 0
        ? `${highRiskCount} of ${total} task${total === 1 ? "" : "s"} scored ≥${highProbabilityScore} on the LLM AI-generated score.`
        : `All ${total} reviewed task${total === 1 ? "" : "s"} scored below ${highProbabilityScore} on the LLM AI-generated score.`);

  return {
    total,
    highRiskCount,
    maxAiScore,
    overallRisk: llmSummary?.overall_risk ?? scoreBasedRisk,
    rationale,
  };
}

/** @deprecated Legacy Pangram-only summary for old cached reports. */
export function summarizeOffboardingPangramAuthenticity(
  tasks: OffboardingAuthenticityTask[],
  highProbabilityScore: number,
): ReturnType<typeof summarizeOffboardingAuthenticity> {
  const total = tasks.length;
  const scores = tasks.map(offboardingPangramTaskAiScore);
  const maxAiScore = scores.length > 0 ? Math.max(...scores) : null;
  const highRiskCount = scores.filter((score) => score >= highProbabilityScore).length;
  const overallRisk =
    maxAiScore == null ? "low" : maxAiScore >= 70 ? "high" : maxAiScore >= 40 ? "medium" : "low";

  const rationale =
    total === 0
      ? "No production-lifecycle tasks were available for analysis."
      : highRiskCount > 0
        ? `${highRiskCount} of ${total} task${total === 1 ? "" : "s"} scored ≥${highProbabilityScore}.`
        : `All ${total} reviewed task${total === 1 ? "" : "s"} scored below ${highProbabilityScore}.`;

  return {
    total,
    highRiskCount,
    maxAiScore,
    overallRisk,
    rationale,
  };
}
