import { z } from "zod";
import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";
import { formatRecentTasksForFeedbackAnalysis } from "@/lib/offboarding-recent-tasks-feedback-analysis";
import type {
  HighRejectionAnalysisResult,
  HighRejectionMetrics,
  OffboardingHighRejectionReport,
} from "@/lib/offboarding-review-high-rejection-types";
import { extractOuterJsonObject } from "@/lib/extract-outer-json-object";
import {
  supportsChatJsonObjectResponseFormat,
  type ResolvedLlmConfig,
} from "@/lib/llm-config";
import { OFFBOARDING_HIGH_REJECTION_MAX_TASKS } from "@/lib/offboarding-review-shared";
import {
  chatCompletionCreateAudited,
  getChatCompletionMessageText,
  getChatModel,
} from "@/lib/llm";

function countRejectionsInTask(task: FleetRecentTaskSummary): number {
  let count = 0;
  for (const entry of task.timeline) {
    if (entry.kind === "feedback" && !entry.isSystem && !entry.isPositive) count += 1;
  }
  return count;
}

/** Prefer tasks with revision-requested feedback when building the LLM prompt. */
export function selectTasksForHighRejectionAnalysis(
  tasks: FleetRecentTaskSummary[],
  maxTasks = OFFBOARDING_HIGH_REJECTION_MAX_TASKS,
): FleetRecentTaskSummary[] {
  return [...tasks]
    .sort((a, b) => countRejectionsInTask(b) - countRejectionsInTask(a))
    .slice(0, maxTasks);
}

const analysisResultSchema = z.object({
  overallSummary: z.string().min(1),
  patterns: z.array(z.string().min(1)).max(8),
  coachingNotes: z.array(z.string().min(1)).max(6),
});

const SYSTEM_PROMPT = `You analyze QA iteration outcomes for a task writer whose work is flagged for a high rate of task rejection.

You receive recent tasks with prompt versions and QA feedback timelines. Revision-requested feedback means QA rejected that iteration and asked for changes.

Focus on:
- Recurring rejection reasons and rubric themes
- Whether rejections cluster on certain environments, projects, or task patterns
- Actionable coaching notes for reducing first-pass rejections

Do not blame QA reviewers. Frame findings as task/prompt quality patterns the writer can improve.

Respond with exactly one JSON object — no markdown:
{
  "overallSummary": "<2-4 sentences summarizing rejection patterns across these tasks>",
  "patterns": ["<recurring theme>"],
  "coachingNotes": ["<specific, actionable coaching note>"]
}`;

function formatMetricsSummary(metrics: HighRejectionMetrics): string {
  const rate =
    metrics.rejectionRatePercent != null
      ? `${metrics.rejectionRatePercent}%`
      : "n/a";
  const reasons =
    metrics.rejectionReasonBreakdown.length > 0
      ? metrics.rejectionReasonBreakdown
          .slice(0, 8)
          .map((row) => `${row.reason}: ${row.count}`)
          .join("; ")
      : "none recorded";
  const unlabeledSamples =
    metrics.unlabeledRejections.length > 0
      ? metrics.unlabeledRejections
          .slice(0, 8)
          .map(
            (row) =>
              `${row.taskKey} #${row.feedbackId}: ${row.displaySummary}`,
          )
          .join("\n")
      : null;
  return [
    `Aggregate rejection rate: ${rate} (${metrics.rejectedCount} rejected / ${metrics.classifiedFeedbackCount} classified QA reviews)`,
    `Tasks with at least one rejection: ${metrics.tasksWithRejectionCount} / ${metrics.taskCount}`,
    `Top rejection reasons: ${reasons}`,
    metrics.unlabeledRejectionCount > 0
      ? `Rejections without structured reason: ${metrics.unlabeledRejectionCount}`
      : null,
    unlabeledSamples ? `Unlabeled rejection samples:\n${unlabeledSamples}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function analyzeHighRejectionTasks(input: {
  displayName: string;
  tasks: FleetRecentTaskSummary[];
  metrics: HighRejectionMetrics;
  llmConfig: ResolvedLlmConfig;
}): Promise<HighRejectionAnalysisResult> {
  const tasks = selectTasksForHighRejectionAnalysis(input.tasks);
  const formattedTasks = formatRecentTasksForFeedbackAnalysis(tasks);
  const userPrompt = [
    `Expert: ${input.displayName}`,
    "",
    formatMetricsSummary(input.metrics),
    "",
    formattedTasks,
  ].join("\n");

  const model = getChatModel(input.llmConfig);
  const completion = await chatCompletionCreateAudited(
    input.llmConfig,
    "offboarding-high-rejection-analysis",
    {
      model,
      temperature: 0.2,
      max_tokens: 8192,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      ...(supportsChatJsonObjectResponseFormat(input.llmConfig)
        ? { response_format: { type: "json_object" as const } }
        : {}),
    },
  );

  const raw = getChatCompletionMessageText(completion.choices[0]?.message);
  if (!raw) throw new Error("Empty response from language model");

  return analysisResultSchema.parse(JSON.parse(extractOuterJsonObject(raw)));
}

export function buildOffboardingHighRejectionReport(input: {
  tasks: FleetRecentTaskSummary[];
  metrics: HighRejectionMetrics;
  flaggedTaskCount: number;
  analysis: HighRejectionAnalysisResult | null;
  model: string | null;
  provider: OffboardingHighRejectionReport["provider"];
}): OffboardingHighRejectionReport {
  return {
    generatedAtIso: new Date().toISOString(),
    model: input.model,
    provider: input.provider,
    flaggedTaskCount: input.flaggedTaskCount,
    metrics: input.metrics,
    analysis: input.analysis,
  };
}
