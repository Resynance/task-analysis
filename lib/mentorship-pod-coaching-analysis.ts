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
import {
  MENTORSHIP_QA_PARTICIPATION_LLM_GUIDANCE,
  MENTORSHIP_QA_REVIEW_LLM_GUIDANCE,
} from "@/lib/mentorship-qa-review-language";

export const mentorshipPodCoachingSpotlightSchema = z.object({
  menteeLabel: z.string().min(1),
  observation: z.string().min(1),
});

export const mentorshipPodCoachingAnalysisResultSchema = z.object({
  overview: z.string().min(1),
  strengths: z.array(z.string().min(1)).min(1).max(5),
  coachingPriorities: z
    .array(coachingPriorityItemSchema)
    .min(1)
    .max(6),
  menteeSpotlights: z
    .array(mentorshipPodCoachingSpotlightSchema)
    .max(8)
    .optional(),
  dataNote: z.string().min(1),
});

export type MentorshipPodCoachingAnalysisResult = z.infer<
  typeof mentorshipPodCoachingAnalysisResultSchema
>;

export type {
  MentorshipPodCoachingSpotlight,
  MentorshipPodCoachingStoredResult,
  PodCoachingPriorityItem,
} from "@/lib/mentorship-pod-coaching-types";

export const mentorshipPodCoachingStoredResultSchema = z.object({
  overview: z.string().min(1),
  strengths: z.array(z.string().min(1)).min(1).max(5),
  coachingPriorities: z
    .array(coachingPriorityItemSchemaRelaxed)
    .min(1)
    .max(6),
  menteeSpotlights: z
    .array(mentorshipPodCoachingSpotlightSchema)
    .max(8)
    .optional(),
  dataNote: z.string().min(1),
});

const MAX_CONTEXT_CHARS = 14_000;

export function trimPodCoachingContextBlock(block: string): string {
  if (block.length <= MAX_CONTEXT_CHARS) return block;
  return `${block.slice(0, MAX_CONTEXT_CHARS)}\n\n[Pod data truncated for model context limit.]`;
}

export type RunMentorshipPodCoachingAnalysisInput = {
  podName: string;
  podDescription: string | null;
  mentorLabels: string[];
  contextBlock: string;
  additionalContext?: string;
  llmConfig: ResolvedLlmConfig;
};

export async function runMentorshipPodCoachingAnalysis(
  input: RunMentorshipPodCoachingAnalysisInput,
): Promise<MentorshipPodCoachingStoredResult> {
  const {
    podName,
    podDescription,
    mentorLabels,
    contextBlock,
    additionalContext,
    llmConfig,
  } = input;

  const system = [
    "You are an expert mentorship coach helping **pod mentors** run effective 1:1 and group coaching for prompt-engineering contributors.",
    "The audience is the mentor(s), not the mentees. Use second person (you/your pod). Be warm, specific, and actionable.",
    "Ground every claim in the pod data provided. If evidence is thin, say so in dataNote and keep recommendations modest.",
    "Focus on: workload balance across mentees, **QA review** patterns (iteration approvals vs rejections with corrective feedback), task lifecycle readiness (development/staging/production), and Slack engagement when present.",
    MENTORSHIP_QA_REVIEW_LLM_GUIDANCE,
    MENTORSHIP_QA_PARTICIPATION_LLM_GUIDANCE,
    "Do **not** invent mentee names beyond those listed. Do **not** cite rubric tier labels (EXCELLENT/AVERAGE/POOR/PRUNED) or internal scoring vocabulary.",
    "In user-facing fields, describe patterns in plain coaching language (clarity, throughput, QA feedback themes, engagement, follow-through).",
    "Return ONLY valid JSON matching this shape (no markdown):",
    '{"overview":string,"strengths":string[],"coachingPriorities":[{"theme":string,"observation":string,"example":string,"coachingActions":string[]}],"menteeSpotlights":[{"menteeLabel":string,"observation":string}]?,"dataNote":string}',
    "overview: balanced summary for mentors — what is going well and where to focus next.",
    "strengths: 1–4 pod-level positives tied to the data.",
    "coachingPriorities: 2–4 items ordered by impact (never more than 4). Use the rejection-reason counts when present to name the top themes (e.g. unclear prompts vs user story). Keep each field concise. example: 1–2 sentences max. coachingActions: 2–4 bullets.",
    "menteeSpotlights: optional 0–4 brief per-mentee notes when situations differ; omit if mentees look similar.",
    "dataNote: limits of the data (time windows, missing Slack, sparse feedback, etc.).",
  ].join("\n");

  const userParts = [
    `Pod name: ${podName}`,
    podDescription?.trim() ? `Pod description: ${podDescription.trim()}` : null,
    mentorLabels.length > 0
      ? `Mentors: ${mentorLabels.join(", ")}`
      : "Mentors: (none listed)",
    "",
    "POD DATA:",
    trimPodCoachingContextBlock(contextBlock),
  ].filter((line): line is string => line != null);

  if (additionalContext?.trim()) {
    userParts.push("", "ADDITIONAL CONTEXT FROM OPERATOR:", additionalContext.trim());
  }

  const model = getChatModel(llmConfig);
  const completion = await chatCompletionCreateAudited(
    llmConfig,
    "mentorship-pod-coaching",
    {
      model,
      temperature: 0.25,
      max_tokens: 4800,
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
    const detail = e instanceof Error ? e.message : "Could not parse coaching JSON";
    const hint =
      detail.includes("truncated") || detail.includes("Incomplete")
        ? " Try again, or shorten extra instructions — the model ran out of output space."
        : "";
    throw new Error(`Could not parse pod coaching output: ${detail}${hint}`);
  }

  const relaxed = mentorshipPodCoachingStoredResultSchema.safeParse(parsed);
  if (!relaxed.success) {
    const detail = relaxed.error.issues[0]?.message ?? "Invalid shape";
    throw new Error(`Could not parse pod coaching output: ${detail}`);
  }

  return relaxed.data;
}
