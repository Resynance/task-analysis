import "server-only";

import { z } from "zod";
import {
  coachingPriorityItemSchema,
  coachingPriorityItemSchemaRelaxed,
} from "@/lib/user-coaching-analysis";
import {
  supportsChatJsonObjectResponseFormat,
  type ResolvedLlmConfig,
} from "@/lib/llm-config";
import { chatCompletionCreateAudited, getChatModel } from "@/lib/llm";
import { parseLlmJsonObject } from "@/lib/parse-llm-json-object";
import type { MentorshipCrossPodStoredResult } from "@/lib/mentorship-cross-pod-types";
import {
  MENTORSHIP_QA_PARTICIPATION_LLM_GUIDANCE,
  MENTORSHIP_QA_REVIEW_LLM_GUIDANCE,
} from "@/lib/mentorship-qa-review-language";

export const crossPodMentorSpotlightSchema = z.object({
  personLabel: z.string().min(1),
  podName: z.string().min(1),
  observation: z.string().min(1),
});

export const mentorshipCrossPodStoredResultSchema = z.object({
  overview: z.string().min(1),
  successfulPodPatterns: z.array(z.string().min(1)).min(1).max(6),
  strugglingPodGaps: z.array(z.string().min(1)).min(1).max(6),
  crossPodRecommendations: z
    .array(coachingPriorityItemSchemaRelaxed)
    .min(1)
    .max(6),
  mentorSpotlights: z.array(crossPodMentorSpotlightSchema).min(0).max(8),
  slackHighlights: z.array(z.string().min(1)).min(0).max(8),
  dataNote: z.string().min(1),
});

const MAX_CONTEXT_CHARS = 28_000;

export function trimCrossPodContextBlock(block: string): string {
  if (block.length <= MAX_CONTEXT_CHARS) return block;
  return `${block.slice(0, MAX_CONTEXT_CHARS)}\n\n[Fleet pod data truncated for model context limit.]`;
}

export type RunMentorshipCrossPodAnalysisInput = {
  podCount: number;
  contextBlock: string;
  additionalContext?: string;
  llmConfig: ResolvedLlmConfig;
};

export async function runMentorshipCrossPodAnalysis(
  input: RunMentorshipCrossPodAnalysisInput,
): Promise<MentorshipCrossPodStoredResult> {
  const { podCount, contextBlock, additionalContext, llmConfig } = input;

  const system = [
    "You are an expert mentorship program lead comparing **multiple mentorship pods** to find what drives success and how to lift lower-performing pods.",
    "The audience is program operators and pod mentors. Be warm, specific, and actionable. Compare pods using the metrics and Slack data provided — do not invent pods or people.",
    "Treat pods with stronger mentee throughput, balanced iteration approval vs rejection among mentees who QA, production-ready lifecycle mix, higher Slack activity, and stronger mentor reply rates as **more successful** unless the data clearly says otherwise.",
    MENTORSHIP_QA_REVIEW_LLM_GUIDANCE,
    MENTORSHIP_QA_PARTICIPATION_LLM_GUIDANCE,
    "Use saved per-pod coaching summaries when present; they were generated from the same underlying metrics — re-interpret any outdated wording about \"rejected feedback\" using the QA review rules above.",
    "In **mentorSpotlights**, celebrate mentors (or highly engaged members flagged as mentors) who show strong Slack presence and/or pods with standout outcomes — name the person and pod from the data.",
    "In **slackHighlights**, call out concrete cross-pod Slack patterns (active channels, mentor reply leaders, quiet pods).",
    "Do **not** cite rubric tier labels (EXCELLENT/AVERAGE/POOR/PRUNED) or internal scoring vocabulary.",
    "Return ONLY valid JSON matching this shape (no markdown):",
    '{"overview":string,"successfulPodPatterns":string[],"strugglingPodGaps":string[],"crossPodRecommendations":[{"theme":string,"observation":string,"example":string,"coachingActions":string[]}],"mentorSpotlights":[{"personLabel":string,"podName":string,"observation":string}],"slackHighlights":string[],"dataNote":string}',
    "overview: fleet-wide comparison — what separates stronger pods and the highest-leverage program moves.",
    "successfulPodPatterns: 2–5 bullets on repeatable wins from higher-performing pods.",
    "strugglingPodGaps: 2–5 bullets on gaps in quieter or lower-throughput pods (without shaming individuals).",
    "crossPodRecommendations: 3–5 prioritized actions operators can take across pods. example: 1–2 sentences max. coachingActions: 2–4 bullets.",
    "mentorSpotlights: 2–6 shout-outs for standout mentors or Slack-active leaders tied to successful engagement.",
    "slackHighlights: 2–5 bullets on Slack-specific findings across pods.",
    "dataNote: limits (missing Slack archive, sparse activity, auto-generated coaching, etc.).",
  ].join("\n");

  const userParts = [
    `Pods in scope: ${podCount}`,
    "",
    "FLEET POD DATA:",
    trimCrossPodContextBlock(contextBlock),
  ];

  if (additionalContext?.trim()) {
    userParts.push("", "ADDITIONAL CONTEXT FROM OPERATOR:", additionalContext.trim());
  }

  const model = getChatModel(llmConfig);
  const completion = await chatCompletionCreateAudited(
    llmConfig,
    "mentorship-cross-pod-analysis",
    {
      model,
      temperature: 0.25,
      max_tokens: 5600,
      messages: [
        { role: "system", content: system },
        { role: "user", content: userParts.join("\n") },
      ],
      ...(supportsChatJsonObjectResponseFormat(llmConfig)
        ? { response_format: { type: "json_object" } as const }
        : {}),
    },
  );

  const raw = completion.choices[0]?.message?.content?.trim() ?? "";
  if (!raw) throw new Error("Empty response from language model");

  let parsed: unknown;
  try {
    parsed = parseLlmJsonObject(raw);
  } catch (e) {
    const detail = e instanceof Error ? e.message : "Could not parse cross-pod JSON";
    const hint =
      detail.includes("truncated") || detail.includes("Incomplete")
        ? " Try again, or shorten extra instructions."
        : "";
    throw new Error(`Could not parse cross-pod analysis output: ${detail}${hint}`);
  }

  const strict = z
    .object({
      overview: z.string().min(1),
      successfulPodPatterns: z.array(z.string().min(1)).min(1).max(6),
      strugglingPodGaps: z.array(z.string().min(1)).min(1).max(6),
      crossPodRecommendations: z.array(coachingPriorityItemSchema).min(1).max(6),
      mentorSpotlights: z.array(crossPodMentorSpotlightSchema).max(8),
      slackHighlights: z.array(z.string().min(1)).max(8),
      dataNote: z.string().min(1),
    })
    .safeParse(parsed);

  if (strict.success) {
    return strict.data;
  }

  const relaxed = mentorshipCrossPodStoredResultSchema.safeParse(parsed);
  if (!relaxed.success) {
    const detail = relaxed.error.issues[0]?.message ?? "Invalid shape";
    throw new Error(`Could not parse cross-pod analysis output: ${detail}`);
  }

  return relaxed.data;
}
