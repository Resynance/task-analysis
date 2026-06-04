import { z } from "zod";
import type {
  QaFeedbackConflictCase,
  QaFeedbackConflictsAnalysisResponse,
} from "@/lib/offboarding-qa-feedback-conflicts-types";
import { extractOuterJsonObject } from "@/lib/extract-outer-json-object";
import type { FleetRecentTaskTimelineEntry } from "@/lib/fleet-recent-task-timeline";
import {
  supportsChatJsonObjectResponseFormat,
  type ResolvedLlmConfig,
} from "@/lib/llm-config";
import {
  chatCompletionCreateAudited,
  getChatCompletionMessageText,
  getChatModel,
} from "@/lib/llm";

export type { QaFeedbackConflictsAnalysisResponse } from "@/lib/offboarding-qa-feedback-conflicts-types";

export { qaFeedbackConflictIssueLabel } from "@/lib/offboarding-qa-feedback-conflicts-types";

const PROMPT_EXCERPT_MAX = 1600;
const FEEDBACK_EXCERPT_MAX = 1200;

const issueKindSchema = z.enum([
  "no_issue",
  "possible_gap",
  "likely_conflict",
  "unclear",
  "not_applicable",
]);

const itemAnalysisSchema = z.object({
  subjectFeedbackId: z.number(),
  taskKey: z.string().min(1),
  issueKind: issueKindSchema,
  rationale: z.string().min(1),
});

const analysisResultSchema = z.object({
  overallSummary: z.string().min(1),
  items: z.array(itemAnalysisSchema),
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
      `  [VERSION v${entry.versionNo ?? "?"} · ${entry.createdAt ?? "unknown"}]`,
      `  ${prompt}`,
    ].join("\n");
  }

  const tone = entry.isPositive ? "APPROVED" : "REVISION REQUESTED";
  const who = entry.createdBy ? `by ${entry.createdBy}` : "by unknown";
  const meta = [
    tone,
    who,
    entry.rejectionReasonLabel ? `reason=${entry.rejectionReasonLabel}` : null,
    entry.promptQualityRating ? `rating=${entry.promptQualityRating}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const body = entry.feedbackContent?.trim()
    ? excerpt(entry.feedbackContent, FEEDBACK_EXCERPT_MAX)
    : "(no feedback text)";

  return [
    `  [QA FEEDBACK #${entry.id} · ${entry.createdAt ?? "unknown"} · ${meta}]`,
    `  ${body}`,
  ].join("\n");
}

export function formatQaConflictCasesForAnalysis(
  reviewerDisplayName: string,
  cases: QaFeedbackConflictCase[],
): string {
  return cases
    .map((qaCase, index) => {
      const subjectTone = qaCase.subjectIsPositive ? "APPROVED" : "REVISION REQUESTED";
      const subjectBody = qaCase.subjectFeedbackContent?.trim()
        ? excerpt(qaCase.subjectFeedbackContent, FEEDBACK_EXCERPT_MAX)
        : "(no feedback text)";

      const laterBlock =
        qaCase.laterFeedback.length > 0
          ? qaCase.laterFeedback
              .map((later) => {
                const tone = later.isPositive ? "APPROVED" : "REVISION REQUESTED";
                const who =
                  later.reviewerDisplayName ?? later.createdBy ?? "unknown reviewer";
                const body = later.feedbackContent?.trim()
                  ? excerpt(later.feedbackContent, FEEDBACK_EXCERPT_MAX)
                  : "(no feedback text)";
                return [
                  `  [LATER QA #${later.feedbackId} · ${later.createdAt ?? "unknown"} · ${tone} · ${who}]`,
                  `  ${body}`,
                ].join("\n");
              })
              .join("\n")
          : "  (no later feedback from other reviewers)";

      const timeline =
        qaCase.timeline.length > 0
          ? qaCase.timeline.map(formatTimelineEntry).join("\n")
          : "  (no timeline)";

      return [
        `CASE ${index + 1}: ${qaCase.taskKey}`,
        `status=${qaCase.taskLifecycleStatus ?? "unknown"}`,
        qaCase.projectName ? `project=${qaCase.projectName}` : null,
        `subject_feedback_id=${qaCase.subjectFeedbackId}`,
        `subject_at=${qaCase.subjectCreatedAt ?? "unknown"}`,
        "",
        "SUBJECT REVIEW (this QA reviewer):",
        `  [${subjectTone} · feedback #${qaCase.subjectFeedbackId}]`,
        `  ${subjectBody}`,
        "",
        "LATER FEEDBACK FROM OTHER REVIEWERS:",
        laterBlock,
        "",
        "FULL TASK TIMELINE:",
        timeline,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n---\n\n");
}

const SYSTEM_PROMPT = `You review whether a QA reviewer's feedback may have been incomplete, incorrect, or in tension with later QA feedback on the same task.

You receive up to 3 cases. Each case is a task where the subject reviewer left QA feedback and at least one other reviewer left feedback afterward on the same task, plus the full prompt version + QA timeline.

For each case:
- Compare the subject reviewer's feedback to the task content (prompt versions) and to the later feedback from other reviewers.
- Focus on whether the later reviewer surfaced issues the subject missed, contradicted the subject, or escalated severity.

issueKind values:
- no_issue: subject feedback appears sound; later feedback (if any) does not indicate a meaningful problem with the subject review
- possible_gap: subject may have missed minor points or been vague; not clearly wrong
- likely_conflict: subject likely missed important issues, was too lenient/strict, or conflicts with substantive later feedback
- unclear: insufficient evidence in the timeline
- not_applicable: subject feedback is trivial/system-only context with nothing substantive to judge

Be evidence-based. Reference feedback ids and version changes.

Respond with exactly one JSON object — no markdown:
{
  "overallSummary": "<2-4 sentences on this reviewer's conflict/gap patterns across cases>",
  "items": [
    {
      "subjectFeedbackId": <number>,
      "taskKey": "<task key>",
      "issueKind": "no_issue"|"possible_gap"|"likely_conflict"|"unclear"|"not_applicable",
      "rationale": "<brief justification>"
    }
  ],
  "patterns": ["<optional recurring pattern>"]
}

Include one item per case in the input, matching subjectFeedbackId and taskKey.`;

export async function analyzeQaFeedbackConflicts(input: {
  reviewerDisplayName: string;
  cases: QaFeedbackConflictCase[];
  llmConfig: ResolvedLlmConfig;
}): Promise<QaFeedbackConflictsAnalysisResponse> {
  const cases = input.cases.slice(0, 3);
  if (cases.length === 0) {
    throw new Error("No feedback cases to analyze.");
  }

  const casesWithLaterFeedback = cases.filter((c) => c.hasLaterFeedback).length;
  const formatted = formatQaConflictCasesForAnalysis(input.reviewerDisplayName, cases);
  const userPrompt = [
    `QA reviewer: ${input.reviewerDisplayName}`,
    `Case count: ${cases.length}`,
    `Cases with later feedback from another reviewer: ${casesWithLaterFeedback}`,
    "",
    formatted,
  ].join("\n");

  const model = getChatModel(input.llmConfig);
  const completion = await chatCompletionCreateAudited(
    input.llmConfig,
    "offboarding-qa-feedback-conflicts-analysis",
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

  const parsed = analysisResultSchema.parse(
    JSON.parse(extractOuterJsonObject(raw)),
  );

  return {
    generatedAtIso: new Date().toISOString(),
    model,
    provider: input.llmConfig.provider,
    caseCount: cases.length,
    casesWithLaterFeedback,
    analysis: parsed,
  };
}
