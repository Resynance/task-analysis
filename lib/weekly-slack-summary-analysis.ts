import "server-only";

import type { ResolvedLlmConfig } from "@/lib/llm-config";
import { chatCompletionCreateAudited, getChatModel, getChatCompletionMessageText } from "@/lib/llm";

const MAX_TRANSCRIPT_CHARS = 48_000;

export type SummarizeWeeklySlackChannelInput = {
  channelName: string;
  windowStartIso: string;
  windowEndIso: string;
  messageCount: number;
  uniqueAuthors: number;
  transcript: string;
  transcriptTruncated: boolean;
  additionalContext?: string;
  llmConfig: ResolvedLlmConfig;
};

export async function summarizeWeeklySlackChannel(
  input: SummarizeWeeklySlackChannelInput,
): Promise<string> {
  const {
    channelName,
    windowStartIso,
    windowEndIso,
    messageCount,
    uniqueAuthors,
    transcript,
    transcriptTruncated,
    additionalContext,
    llmConfig,
  } = input;

  let body = transcript;
  if (body.length > MAX_TRANSCRIPT_CHARS) {
    body = `${body.slice(0, MAX_TRANSCRIPT_CHARS)}\n\n[Transcript truncated for model context.]`;
  }

  const extra = additionalContext?.trim()
    ? `\n\nOperator notes:\n${additionalContext.trim()}`
    : "";

  const system = `You summarize Slack channels for Fleet task-design operations leadership.
Write clear, factual markdown. Do not invent messages or decisions not supported by the transcript.
If the channel was quiet, say so briefly. Use bullet lists where helpful.`;

  const user = `Summarize human Slack activity in #${channelName} from ${windowStartIso} through ${windowEndIso} (UTC).

Stats: ${messageCount} messages, ${uniqueAuthors} unique authors${
    transcriptTruncated ? " (older messages omitted from transcript)" : ""
  }.

Use these sections:
## Highlights
## Blockers & risks
## Process, rubric & QA
## Tooling & workflow
## Open questions

Transcript:
${body || "(no messages in window)"}${extra}`;

  const completion = await chatCompletionCreateAudited(
    llmConfig,
    "weekly_slack_summary",
    {
      model: getChatModel(llmConfig),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0.3,
    },
  );

  const text = getChatCompletionMessageText(completion.choices[0]?.message)?.trim();
  if (!text) {
    throw new Error(`Empty summary for #${channelName}`);
  }
  return text;
}
