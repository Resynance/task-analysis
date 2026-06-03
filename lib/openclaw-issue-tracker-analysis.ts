import "server-only";

import { z } from "zod";
import {
  OPENCLAW_ISSUE_TRACKER_CHANNEL_NAME,
} from "@/lib/openclaw-issue-tracker-channel";
import type {
  OpenclawTrackedIssue,
  OpenclawIssueStatus,
} from "@/lib/openclaw-issue-tracker-types";
import {
  supportsChatJsonObjectResponseFormat,
  type ResolvedLlmConfig,
} from "@/lib/llm-config";
import { chatCompletionCreateAudited, getChatModel } from "@/lib/llm";
import { parseLlmJsonObject } from "@/lib/parse-llm-json-object";

const MAX_TRANSCRIPT_CHARS = 64_000;
const MAX_PRIOR_ISSUES_CHARS = 32_000;

const issueStatusSchema = z.enum([
  "open",
  "in_progress",
  "resolved",
  "wont_fix",
  "duplicate",
]);

const trackedIssueSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(200),
  description: z.string().min(1).max(2000),
  status: issueStatusSchema,
  reported_at_iso: z.string().nullable().optional(),
  last_updated_at_iso: z.string().nullable().optional(),
  reported_by: z.string().nullable().optional(),
  source_message_ts: z.array(z.string()).max(20).optional(),
  notes: z.string().max(1000).nullable().optional(),
});

const analysisResultSchema = z.object({
  issues: z.array(trackedIssueSchema).max(120),
  analysis_notes: z.string().max(2000).nullable().optional(),
});

export type ExtractOpenclawIssuesInput = {
  transcript: string;
  transcriptTruncated: boolean;
  messageCount: number;
  windowStartIso: string;
  windowEndIso: string;
  isFirstRun: boolean;
  priorIssues: OpenclawTrackedIssue[];
  llmConfig: ResolvedLlmConfig;
};

function normalizeIssue(raw: z.infer<typeof trackedIssueSchema>): OpenclawTrackedIssue {
  return {
    id: raw.id.trim(),
    title: raw.title.trim(),
    description: raw.description.trim(),
    status: raw.status as OpenclawIssueStatus,
    reportedAtIso: raw.reported_at_iso?.trim() || null,
    lastUpdatedAtIso: raw.last_updated_at_iso?.trim() || null,
    reportedBy: raw.reported_by?.trim() || null,
    sourceMessageTs: (raw.source_message_ts ?? []).map((ts) => ts.trim()).filter(Boolean),
    notes: raw.notes?.trim() || null,
  };
}

function formatPriorIssuesForPrompt(issues: OpenclawTrackedIssue[]): string {
  if (issues.length === 0) return "(none — first run)";
  const compact = issues.map((issue) => ({
    id: issue.id,
    title: issue.title,
    description: issue.description,
    status: issue.status,
    reported_at_iso: issue.reportedAtIso,
    last_updated_at_iso: issue.lastUpdatedAtIso,
    reported_by: issue.reportedBy,
    source_message_ts: issue.sourceMessageTs,
    notes: issue.notes,
    status_locked: Boolean(issue.statusLocked),
    manual_origin: Boolean(issue.manualOrigin),
  }));
  let json = JSON.stringify(compact, null, 2);
  if (json.length > MAX_PRIOR_ISSUES_CHARS) {
    json = `${json.slice(0, MAX_PRIOR_ISSUES_CHARS)}\n[Prior issues truncated for context.]`;
  }
  return json;
}

export async function extractOpenclawIssuesFromSlack(
  input: ExtractOpenclawIssuesInput,
): Promise<{ issues: OpenclawTrackedIssue[]; analysisNotes: string | null }> {
  let body = input.transcript;
  if (body.length > MAX_TRANSCRIPT_CHARS) {
    body = `${body.slice(0, MAX_TRANSCRIPT_CHARS)}\n\n[Transcript truncated for model context.]`;
  }

  const system = [
    "You maintain an issue tracker for the OpenClaw task-writing sprint based on Slack messages.",
    "Extract **reported problems, bugs, blockers, regressions, tooling failures, and process gaps** discussed in the channel.",
    "Do not invent issues not supported by the transcript. Ignore casual chatter unless it reports a concrete problem.",
    "Reuse stable `id` slugs (kebab-case, e.g. `export-script-timeout`) from prior issues when the same underlying issue appears again.",
    "Update `status` when the transcript shows resolution, work in progress, or explicit won't-fix / duplicate decisions.",
    "Never change `status` for issues where `status_locked` is true in the prior list — keep their status exactly.",
    "Always retain issues with `manual_origin: true` from the prior list (merge Slack evidence into them when relevant).",
    "Status values: open | in_progress | resolved | wont_fix | duplicate.",
    "Return ONLY valid JSON (no markdown):",
    '{"issues":[{"id":string,"title":string,"description":string,"status":"open"|"in_progress"|"resolved"|"wont_fix"|"duplicate","reported_at_iso":string|null,"last_updated_at_iso":string|null,"reported_by":string|null,"source_message_ts":string[],"notes":string|null}],"analysis_notes":string|null}',
  ].join("\n");

  const runMode = input.isFirstRun
    ? "This is the **first run** — build the full issue list from the transcript."
    : "This is an **incremental run** — merge the prior issue list with new Slack messages. Keep resolved issues unless reopened; add new issues; update statuses and descriptions when evidence appears.";

  const user = [
    runMode,
    "",
    `Channel: #${OPENCLAW_ISSUE_TRACKER_CHANNEL_NAME}`,
    `Message window: ${input.windowStartIso} → ${input.windowEndIso} (UTC)`,
    `Messages in this pass: ${input.messageCount}${
      input.transcriptTruncated ? " (transcript may omit older lines in window)" : ""
    }`,
    "",
    "PRIOR ISSUE LIST (JSON):",
    formatPriorIssuesForPrompt(input.priorIssues),
    "",
    "NEW / FULL TRANSCRIPT FOR THIS PASS:",
    body || "(no messages in window)",
  ].join("\n");

  const model = getChatModel(input.llmConfig);
  const completion = await chatCompletionCreateAudited(
    input.llmConfig,
    "openclaw_issue_tracker",
    {
      model,
      temperature: 0.2,
      max_tokens: 8000,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      ...(supportsChatJsonObjectResponseFormat(input.llmConfig)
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
    const detail = e instanceof Error ? e.message : "Could not parse issue tracker JSON";
    throw new Error(`Could not parse issue tracker output: ${detail}`);
  }

  const validated = analysisResultSchema.safeParse(parsed);
  if (!validated.success) {
    const detail = validated.error.issues[0]?.message ?? "Invalid shape";
    throw new Error(`Could not parse issue tracker output: ${detail}`);
  }

  const issues = validated.data.issues.map(normalizeIssue);
  return {
    issues,
    analysisNotes: validated.data.analysis_notes?.trim() || null,
  };
}
