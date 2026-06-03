import { z } from "zod";
import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";
import type { FleetRecentTaskTimelineEntry } from "@/lib/fleet-recent-task-timeline";
import type { RecentTaskFeedbackAnalysisResponse } from "@/lib/offboarding-recent-tasks-feedback-analysis-types";
import { extractOuterJsonObject } from "@/lib/extract-outer-json-object";
import {
  supportsChatJsonObjectResponseFormat,
  type ResolvedLlmConfig,
} from "@/lib/llm-config";
import {
  chatCompletionCreateAudited,
  getChatCompletionMessageText,
  getChatModel,
} from "@/lib/llm";

export type {
  RecentTaskFeedbackAnalysisResponse,
  RecentTaskFeedbackAnalysisResult,
  RecentTaskFeedbackItemAnalysis,
  RecentTaskFeedbackTaskAnalysis,
  RecentTaskFeedbackVerdict,
} from "@/lib/offboarding-recent-tasks-feedback-analysis-types";

export {
  recentTaskFeedbackVerdictLabel,
} from "@/lib/offboarding-recent-tasks-feedback-analysis-types";

const PROMPT_EXCERPT_MAX = 1800;
const TASKS_IN_PROMPT_MAX = 10;

const recentTaskFeedbackVerdictSchema = z.enum([
  "addressed",
  "partially_addressed",
  "ignored_or_missed",
  "not_applicable",
]);

const recentTaskFeedbackItemAnalysisSchema = z.object({
  feedbackId: z.union([z.number(), z.string()]),
  verdict: recentTaskFeedbackVerdictSchema,
  rationale: z.string().min(1),
});

const recentTaskFeedbackTaskAnalysisSchema = z.object({
  taskKey: z.string().min(1),
  taskSummary: z.string().min(1),
  items: z.array(recentTaskFeedbackItemAnalysisSchema),
});

const recentTaskFeedbackAnalysisResultSchema = z.object({
  overallSummary: z.string().min(1),
  tasks: z.array(recentTaskFeedbackTaskAnalysisSchema),
  patterns: z.array(z.string().min(1)).max(8).optional(),
});

function excerpt(text: string, maxLen: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1)}…`;
}

function formatTimelineEntry(entry: FleetRecentTaskTimelineEntry): string {
  if (entry.kind === "version") {
    const prompt = entry.prompt?.trim()
      ? excerpt(entry.prompt, PROMPT_EXCERPT_MAX)
      : "(empty prompt)";
    return [
      `  [VERSION v${entry.versionNo ?? "?"} · ${entry.createdAt ?? "unknown time"}]`,
      `  ${prompt}`,
    ].join("\n");
  }

  const tone = entry.isPositive ? "APPROVED" : "REVISION REQUESTED";
  const meta = [
    tone,
    entry.rejectionReasonLabel ? `reason=${entry.rejectionReasonLabel}` : null,
    entry.promptQualityRating ? `rating=${entry.promptQualityRating}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const body = entry.feedbackContent?.trim()
    ? excerpt(entry.feedbackContent, 1200)
    : "(no feedback text)";

  return [
    `  [QA FEEDBACK #${entry.id} · ${entry.createdAt ?? "unknown time"} · ${meta}]`,
    `  ${body}`,
  ].join("\n");
}

export function countRevisionFeedbackInTasks(tasks: FleetRecentTaskSummary[]): number {
  let count = 0;
  for (const task of tasks) {
    for (const entry of task.timeline) {
      if (entry.kind === "feedback" && !entry.isPositive) count += 1;
    }
  }
  return count;
}

export function formatRecentTasksForFeedbackAnalysis(
  tasks: FleetRecentTaskSummary[],
): string {
  const limited = tasks.slice(0, TASKS_IN_PROMPT_MAX);
  const blocks = limited.map((task, index) => {
    const label = task.key ?? task.id.slice(0, 8);
    const header = [
      `TASK ${index + 1}: ${label}`,
      `status=${task.taskLifecycleStatus ?? "unknown"}`,
      task.projectName ? `project=${task.projectName}` : null,
      task.envKey ? `env=${task.envKey}` : null,
      `versions=${task.versionCount}`,
      `feedback=${task.feedbackCount}`,
    ]
      .filter(Boolean)
      .join(" · ");

    const timeline =
      task.timeline.length > 0
        ? task.timeline.map(formatTimelineEntry).join("\n")
        : "  (no timeline entries)";

    return `${header}\n${timeline}`;
  });

  return blocks.join("\n\n---\n\n");
}

const SYSTEM_PROMPT = `You evaluate whether an expert incorporated QA revision feedback into later prompt versions.

You receive up to 10 recent production tasks. Each task includes a chronological timeline of prompt versions and QA feedback entries.

For each revision-requested QA feedback entry (not approvals):
- Compare the feedback to all subsequent prompt versions in that same task.
- Classify whether the expert addressed the feedback:
  - addressed: later version(s) clearly implement the requested changes
  - partially_addressed: some but not all feedback points were incorporated, or changes were superficial
  - ignored_or_missed: subsequent versions show no meaningful attempt to address the feedback
  - not_applicable: only for positive/system feedback with nothing to revise, or when there is no later version to compare

Be evidence-based. Quote or paraphrase specific feedback points and what changed (or did not change) in later versions.

Respond with exactly one JSON object — no markdown, no text before or after:
{
  "overallSummary": "<2-4 sentences on whether this expert generally follows QA feedback across these tasks>",
  "tasks": [
    {
      "taskKey": "<task key from input>",
      "taskSummary": "<1-2 sentence summary for this task>",
      "items": [
        {
          "feedbackId": <number matching QA FEEDBACK #id>,
          "verdict": "addressed"|"partially_addressed"|"ignored_or_missed"|"not_applicable",
          "rationale": "<brief evidence-based justification>"
        }
      ]
    }
  ],
  "patterns": ["<optional recurring pattern across tasks>"]
}

Include a task entry for every task in the input. Include an item for every revision-requested feedback entry. Use not_applicable for approvals unless you are summarizing them in taskSummary only — do not omit revision-requested feedback.`;

export async function analyzeRecentTasksFeedbackFollowThrough(input: {
  displayName: string;
  tasks: FleetRecentTaskSummary[];
  llmConfig: ResolvedLlmConfig;
}): Promise<RecentTaskFeedbackAnalysisResponse> {
  const tasks = input.tasks.slice(0, TASKS_IN_PROMPT_MAX);
  if (tasks.length === 0) {
    throw new Error("No tasks to analyze.");
  }

  const revisionFeedbackCount = countRevisionFeedbackInTasks(tasks);
  const formattedTasks = formatRecentTasksForFeedbackAnalysis(tasks);
  const userPrompt = [
    `Expert: ${input.displayName}`,
    `Task count: ${tasks.length}`,
    `Revision-requested feedback entries: ${revisionFeedbackCount}`,
    "",
    formattedTasks,
  ].join("\n");

  const model = getChatModel(input.llmConfig);
  const completion = await chatCompletionCreateAudited(
    input.llmConfig,
    "offboarding-recent-tasks-feedback-analysis",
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

  const parsed = recentTaskFeedbackAnalysisResultSchema.parse(
    JSON.parse(extractOuterJsonObject(raw)),
  );

  return {
    generatedAtIso: new Date().toISOString(),
    model,
    provider: input.llmConfig.provider,
    taskCount: tasks.length,
    revisionFeedbackCount,
    analysis: parsed,
  };
}
