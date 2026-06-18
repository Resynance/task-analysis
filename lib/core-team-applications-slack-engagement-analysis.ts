import "server-only";

import { z } from "zod";
import {
  supportsChatJsonObjectResponseFormat,
  type ResolvedLlmConfig,
} from "@/lib/llm-config";
import { chatCompletionCreateAudited, getChatModel } from "@/lib/llm";
import { parseLlmJsonObject } from "@/lib/parse-llm-json-object";

export const slackEngagementGradeSchema = z.enum([
  "excellent",
  "good",
  "mixed",
  "limited",
  "insufficient_data",
]);

export const coreTeamApplicantSlackEngagementAnalysisSchema = z.object({
  helpfulnessGrade: slackEngagementGradeSchema,
  engagementGrade: slackEngagementGradeSchema,
  helpfulnessSummary: z.string().min(1),
  engagementSummary: z.string().min(1),
  strengths: z.array(z.string().min(1)).max(5),
  concerns: z.array(z.string().min(1)).max(5),
  notableExamples: z.array(z.string().min(1)).max(4),
  dataNote: z.string().min(1),
});

export type CoreTeamApplicantSlackEngagementLlmResult = z.infer<
  typeof coreTeamApplicantSlackEngagementAnalysisSchema
>;

export type RunCoreTeamApplicantSlackEngagementAnalysisInput = {
  displayName: string;
  transcript: string;
  transcriptTruncated: boolean;
  channelCount: number;
  messageCount: number;
  responseCount: number;
  transcriptMessageCount: number;
  additionalContext?: string;
  llmConfig: ResolvedLlmConfig;
};

export function insufficientDataSlackEngagementResult(
  dataNote: string,
  stats: {
    channelCount: number;
    messageCount: number;
    responseCount: number;
    transcriptMessageCount: number;
    transcriptTruncated: boolean;
  },
): CoreTeamApplicantSlackEngagementLlmResult {
  return {
    helpfulnessGrade: "insufficient_data",
    engagementGrade: "insufficient_data",
    helpfulnessSummary:
      "Not enough Slack message text in the archive to assess how helpful this applicant is in channels.",
    engagementSummary:
      "Not enough Slack message text in the archive to assess how engaged this applicant is in channels.",
    strengths: [],
    concerns: [],
    notableExamples: [],
    dataNote,
  };
}

export async function runCoreTeamApplicantSlackEngagementAnalysis(
  input: RunCoreTeamApplicantSlackEngagementAnalysisInput,
): Promise<CoreTeamApplicantSlackEngagementLlmResult> {
  if (input.transcriptMessageCount === 0 || !input.transcript.trim()) {
    return insufficientDataSlackEngagementResult(
      "No Slack messages with text were found for this applicant in archived channels.",
      {
        channelCount: input.channelCount,
        messageCount: input.messageCount,
        responseCount: input.responseCount,
        transcriptMessageCount: input.transcriptMessageCount,
        transcriptTruncated: input.transcriptTruncated,
      },
    );
  }

  const system = [
    "You evaluate a Fleet task-design contributor's Slack participation for a **core team application** review.",
    "Use only the applicant's own messages in the transcript. Do not invent quotes or behaviors.",
    "Grade **helpfulness** (how useful, constructive, and supportive their messages are to teammates) and **engagement** (how actively and consistently they participate, including thread replies).",
    "Grade scale for each dimension:",
    "- excellent: consistently substantive, proactive, and helpful; strong community contributor",
    "- good: regularly helpful and engaged with minor gaps",
    "- mixed: some helpful engagement but uneven quality, depth, or follow-through",
    "- limited: sparse or mostly low-signal participation",
    "- insufficient_data: too few messages to judge (use only when transcript is very thin)",
    "Be fair and evidence-based. Quote or paraphrase specific patterns from the transcript in summaries and examples.",
    "Return ONLY valid JSON (no markdown):",
    '{"helpfulnessGrade":"excellent"|"good"|"mixed"|"limited"|"insufficient_data","engagementGrade":"excellent"|"good"|"mixed"|"limited"|"insufficient_data","helpfulnessSummary":string,"engagementSummary":string,"strengths":string[],"concerns":string[],"notableExamples":string[],"dataNote":string}',
    "strengths/concerns: 0–4 concise bullets each, tied to evidence.",
    "notableExamples: 0–3 short paraphrased examples (no need for exact quotes).",
    "dataNote: limits of the sample (truncation, channel coverage, low volume).",
  ].join("\n");

  const extra = input.additionalContext?.trim()
    ? `\n\nOperator notes:\n${input.additionalContext.trim()}`
    : "";

  const user = `Applicant: ${input.displayName}

Stats: ${input.channelCount} channels, ${input.messageCount} top-level posts, ${input.responseCount} thread replies, ${input.transcriptMessageCount} messages in transcript${
    input.transcriptTruncated ? " (transcript truncated)" : ""
  }.

Transcript (applicant messages only):
${input.transcript}${extra}`;

  const completion = await chatCompletionCreateAudited(
    input.llmConfig,
    "core-team-applicant-slack-engagement",
    {
      model: getChatModel(input.llmConfig),
      temperature: 0.25,
      max_tokens: 2800,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      ...(supportsChatJsonObjectResponseFormat(input.llmConfig)
        ? { response_format: { type: "json_object" as const } }
        : {}),
    },
  );

  const raw = completion.choices[0]?.message?.content?.trim() ?? "";
  if (!raw) throw new Error("Empty response from language model");

  let parsed: unknown;
  try {
    parsed = parseLlmJsonObject(raw);
  } catch (e) {
    const detail = e instanceof Error ? e.message : "Could not parse JSON";
    throw new Error(`Could not parse Slack engagement analysis: ${detail}`);
  }

  const result = coreTeamApplicantSlackEngagementAnalysisSchema.safeParse(parsed);
  if (!result.success) {
    const detail = result.error.issues[0]?.message ?? "Invalid shape";
    throw new Error(`Could not parse Slack engagement analysis: ${detail}`);
  }

  return result.data;
}
