import type { OffboardingPangramAuthenticityTask } from "@/lib/offboarding-review-authenticity-types";
import { offboardingPangramTaskAiScore } from "@/lib/offboarding-review-authenticity-types";

export { offboardingPangramTaskAiScore };

export function summarizeOffboardingPangramAuthenticity(
  tasks: OffboardingPangramAuthenticityTask[],
  highProbabilityScore: number,
): {
  total: number;
  highRiskCount: number;
  maxAiScore: number | null;
  overallRisk: "low" | "medium" | "high";
  rationale: string;
} {
  const total = tasks.length;
  const scores = tasks.map(offboardingPangramTaskAiScore);
  const maxAiScore = scores.length > 0 ? Math.max(...scores) : null;
  const highRiskCount = scores.filter((score) => score >= highProbabilityScore).length;
  const overallRisk =
    maxAiScore == null ? "low" : maxAiScore >= 70 ? "high" : maxAiScore >= 40 ? "medium" : "low";

  const rationale =
    total === 0
      ? "No production-lifecycle tasks were available for Pangram analysis."
      : highRiskCount > 0
        ? `${highRiskCount} of ${total} task${total === 1 ? "" : "s"} scored ≥${highProbabilityScore} on Pangram AI-generated fraction.`
        : `All ${total} reviewed task${total === 1 ? "" : "s"} scored below ${highProbabilityScore} on Pangram AI-generated fraction.`;

  return {
    total,
    highRiskCount,
    maxAiScore,
    overallRisk,
    rationale,
  };
}
