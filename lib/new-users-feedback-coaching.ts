import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  supportsChatJsonObjectResponseFormat,
  type ResolvedLlmConfig,
} from "@/lib/llm-config";
import { chatCompletionCreateAudited, getChatModel } from "@/lib/llm";
import { buildNewUsersFeedbackReport } from "@/lib/new-users-feedback-report";
import type { NewUsersFeedbackItem } from "@/lib/new-users-feedback-report-types";
import type { NewUsersFeedbackReviewerStats } from "@/lib/new-users-feedback-reviewer-stats";
import {
  newUsersReportProjectLabel,
  type NewUsersReportBuildOptions,
} from "@/lib/new-users-report-types";
import { NEW_USERS_SYNTHETIC_DATA_DIRECTIVE } from "@/lib/new-users-themes";
import { promptQualityRatingLabel } from "@/lib/feedback-prompt-quality-rating";
import { formatReviewerStatsForCoachingPrompt } from "@/lib/new-users-feedback-reviewer-stats";
import { parseLlmJsonObject } from "@/lib/parse-llm-json-object";

const MAX_SAMPLES = 42;
const MAX_PER_HIGHLIGHT_REVIEWER = 6;
const MAX_FEEDBACK_BODY_CHARS = 1400;
const MAX_ADDITIONAL_CONTEXT_CHARS = 8000;
const MAX_QUOTE_CHARS = 280;

const evidenceItemSchema = z.object({
  sampleId: z.string().min(1),
  taskKey: z.string().nullable().optional(),
  reviewerLabel: z.string().optional(),
  quote: z.string().min(8),
  note: z.string().min(1),
});

const strengthItemSchema = z.object({
  title: z.string().min(1),
  body: z.string().min(1),
  evidence: z.array(evidenceItemSchema).min(1).max(2),
});

const improvementItemSchema = strengthItemSchema.extend({
  strongerAlternative: z.string().min(24),
});

const reviewerEvidenceSchema = z.object({
  sampleId: z.string().min(1),
  taskKey: z.string().nullable().optional(),
  qaOutcome: z.enum(["approved", "rejected", "unknown"]),
  quote: z.string().min(8),
  issue: z.string().min(1),
});

const reviewerSpotlightSchema = z
  .array(
    z.object({
      reviewerLabel: z.string().min(1),
      summary: z.string().min(1),
      coachingFocus: z.string().min(1),
      evidenceQuotes: z.array(reviewerEvidenceSchema).min(1).max(3),
      concreteActions: z.array(z.string().min(12)).min(2).max(4),
    }),
  )
  .max(5);

const exemplaryReviewerSchema = z
  .array(
    z.object({
      reviewerLabel: z.string().min(1),
      summary: z.string().min(1),
      exemplarNote: z.string().min(1),
      evidenceQuotes: z.array(reviewerEvidenceSchema).min(1).max(3),
      concreteActions: z.array(z.string().min(12)).min(2).max(4),
    }),
  )
  .max(5);

export const newUsersFeedbackCoachingSchema = z.object({
  overview: z.string().min(1),
  strengths: z.array(strengthItemSchema).min(2).max(5),
  improvements: z.array(improvementItemSchema).min(2).max(5),
  reviewersNeedingFocus: reviewerSpotlightSchema.default([]),
  exemplaryReviewers: exemplaryReviewerSchema.default([]),
});

export type NewUsersFeedbackCoachingReport = z.infer<
  typeof newUsersFeedbackCoachingSchema
>;

export type NewUsersFeedbackCoachingEvidence = z.infer<typeof evidenceItemSchema>;
export type NewUsersFeedbackReviewerEvidence = z.infer<typeof reviewerEvidenceSchema>;

function truncate(s: string, max: number): string {
  const t = s.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max)}… [truncated]`;
}

function quoteExcerpt(body: string): string {
  const t = body.trim().replace(/\s+/g, " ");
  if (t.length <= MAX_QUOTE_CHARS) return t;
  return `${t.slice(0, MAX_QUOTE_CHARS)}…`;
}

function reviewerMatches(item: NewUsersFeedbackItem, reviewerKey: string): boolean {
  return item.reviewerLabel.trim().toLowerCase() === reviewerKey;
}

function pickCoachingSamples(
  items: NewUsersFeedbackItem[],
  reviewerStats: NewUsersFeedbackReviewerStats,
): NewUsersFeedbackItem[] {
  if (items.length <= MAX_SAMPLES) return items;

  const picked: NewUsersFeedbackItem[] = [];
  const seen = new Set<string>();

  function add(item: NewUsersFeedbackItem) {
    if (picked.length >= MAX_SAMPLES || seen.has(item.id)) return;
    picked.push(item);
    seen.add(item.id);
  }

  const highlightKeys = [
    ...reviewerStats.suggestedForCoaching.map((r) => r.reviewerKey),
    ...reviewerStats.suggestedExemplary.map((r) => r.reviewerKey),
  ];

  for (const key of highlightKeys) {
    const reviewerItems = items.filter((i) => reviewerMatches(i, key));
    const rejected = reviewerItems.filter((i) => i.qaOutcome === "rejected");
    const approved = reviewerItems.filter((i) => i.qaOutcome === "approved");
    const byVagueness = [...reviewerItems].sort(
      (a, b) => a.feedbackBody.trim().length - b.feedbackBody.trim().length,
    );
    const byDetail = [...reviewerItems].sort(
      (a, b) => b.feedbackBody.trim().length - a.feedbackBody.trim().length,
    );

    for (const item of rejected.slice(0, 2)) add(item);
    for (const item of byVagueness.slice(0, 2)) add(item);
    for (const item of approved.slice(0, 2)) add(item);
    for (const item of byDetail.slice(0, 2)) add(item);
    if (picked.length >= MAX_SAMPLES) break;
  }

  const buckets: Record<string, NewUsersFeedbackItem[]> = {
    rejected: [],
    approved: [],
    unknown: [],
  };
  for (const item of items) {
    if (seen.has(item.id)) continue;
    buckets[item.qaOutcome]?.push(item);
  }

  const perBucketLimit = Math.max(5, Math.floor((MAX_SAMPLES - picked.length) / 3));
  for (const bucket of ["rejected", "approved", "unknown"] as const) {
    const sorted =
      bucket === "rejected"
        ? [...buckets[bucket]].sort(
            (a, b) => a.feedbackBody.trim().length - b.feedbackBody.trim().length,
          )
        : bucket === "approved"
          ? [...buckets[bucket]].sort(
              (a, b) => b.feedbackBody.trim().length - a.feedbackBody.trim().length,
            )
          : buckets[bucket];
    let remaining = perBucketLimit;
    for (const item of sorted) {
      if (picked.length >= MAX_SAMPLES) break;
      add(item);
      if (--remaining <= 0) break;
    }
  }

  for (const item of items) {
    if (picked.length >= MAX_SAMPLES) break;
    add(item);
  }

  return picked;
}

function formatReviewerDigests(
  items: NewUsersFeedbackItem[],
  reviewerStats: NewUsersFeedbackReviewerStats,
): string {
  const keys = [
    ...reviewerStats.suggestedForCoaching.map((r) => ({
      key: r.reviewerKey,
      label: r.reviewerLabel,
      kind: "coaching" as const,
    })),
    ...reviewerStats.suggestedExemplary.map((r) => ({
      key: r.reviewerKey,
      label: r.reviewerLabel,
      kind: "exemplary" as const,
    })),
  ];
  if (keys.length === 0) return "";

  const blocks: string[] = ["## Highlighted reviewer excerpts (use sample_id when citing)"];
  for (const { key, label, kind } of keys) {
    const reviewerItems = items
      .filter((i) => reviewerMatches(i, key))
      .sort((a, b) => {
        if (kind === "coaching") {
          return a.feedbackBody.trim().length - b.feedbackBody.trim().length;
        }
        return b.feedbackBody.trim().length - a.feedbackBody.trim().length;
      })
      .slice(0, MAX_PER_HIGHLIGHT_REVIEWER);

    if (reviewerItems.length === 0) continue;

    blocks.push(`### ${label} (${kind})`);
    for (const item of reviewerItems) {
      blocks.push(
        [
          `- task_key: ${item.taskKey ?? "—"} · outcome: ${item.qaOutcome}`,
          `  excerpt: "${quoteExcerpt(item.feedbackBody)}"`,
        ].join("\n"),
      );
    }
  }
  return blocks.join("\n");
}

function formatFeedbackSampleBlock(
  item: NewUsersFeedbackItem,
  sampleId: string,
): string {
  const rating =
    item.promptQualityRating != null
      ? promptQualityRatingLabel(item.promptQualityRating)
      : "—";
  return [
    `- sample_id: ${sampleId}`,
    `  writer_days_since_join: ${item.writerDaysSinceJoin ?? "—"}`,
    `  writer: ${item.writerName} (${item.writerEmail})`,
    `  reviewer: ${item.reviewerLabel}`,
    `  project: ${item.projectKey}`,
    `  env: ${item.envKey ?? "—"}`,
    `  lifecycle: ${item.lifecycleStatus ?? "legacy/unset"}`,
    `  task_rubric_score: ${item.promptScore ?? "unscored"}`,
    `  qa_outcome: ${item.qaOutcome}`,
    item.rejectionReasonLabel
      ? `  rejection_reason_label: ${item.rejectionReasonLabel}`
      : null,
    `  prompt_quality_rating: ${rating}`,
    `  task_key: ${item.taskKey ?? "—"}`,
    `  feedback: ${truncate(item.feedbackBody, MAX_FEEDBACK_BODY_CHARS)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

const SPECIFICITY_RULES = `**Specificity rules (mandatory):**
- Every theme in **strengths** and **improvements** MUST cite at least one **sample_id** in \`evidence\` with a **short verbatim quote** (≤${MAX_QUOTE_CHARS} chars) copied from that sample's feedback field.
- **Forbidden** without evidence: generic advice like "be more specific", "add actionable steps", "improve tone", or "align with rubric" with no quoted example.
- Each **improvements** item MUST include **strongerAlternative**: a concrete rewrite sketch (2–5 sentences) showing how a reviewer could phrase feedback better for that pattern—reference the same task/outcome, not a hypothetical new task.
- **reviewersNeedingFocus** / **exemplaryReviewers**: each entry needs **evidenceQuotes** (1–3) with sample_id + quote + **issue** (what is weak or strong about that quote). **concreteActions** must be verb-led bullets tied to those quotes (e.g. "When rejecting for X, name the rubric clause and one fix" — not "be clearer").
- In **overview**, name 1–2 recurring patterns using cohort language AND point to what reviewers did in the samples (e.g. "several rejections cite 'doesn't meet bar' without naming which criterion").
- Prefer fewer, sharper themes over broad laundry lists.`;

export async function runNewUsersFeedbackCoachingAnalysis(
  prisma: PrismaClient,
  llm: ResolvedLlmConfig,
  options: NewUsersReportBuildOptions & {
    additionalContext?: string;
  } = {},
): Promise<{
  report: NewUsersFeedbackCoachingReport;
  feedbackCount: number;
  samplesUsed: number;
}> {
  const cohort = await buildNewUsersFeedbackReport(prisma, options);
  const reviewerStats = cohort.reviewerStats;
  const samples = pickCoachingSamples(cohort.items, reviewerStats);

  if (samples.length === 0) {
    throw new Error(
      `No QA feedback found on tasks by writers who joined in the last ${cohort.maxJoinDays} days.`,
    );
  }

  const extra =
    options.additionalContext?.trim().slice(0, MAX_ADDITIONAL_CONTEXT_CHARS) ??
    "";

  const system = `You coach **QA reviewers** who write feedback for newly onboarded task writers.
Your job is to improve the **quality of reviewer feedback** (clarity, specificity, actionability, tone, consistency with outcomes)—not to coach writers on how to write tasks.
The user message includes real QA feedback excerpts on tasks from writers who joined recently. Tasks may be in **any lifecycle** (staging, production, etc.).

${NEW_USERS_SYNTHETIC_DATA_DIRECTIVE}

${SPECIFICITY_RULES}

- **strengths**: patterns in feedback that helps new writers learn—each with evidence quotes from strong samples.
- **improvements**: actionable guidance with evidence from weak/vague samples plus a **strongerAlternative** rewrite.
- **reviewersNeedingFocus**: reviewers who would benefit most from coaching. Use **exact** \`reviewer\` labels from the roster. Ground every point in their excerpts.
- **exemplaryReviewers**: reviewers whose feedback is especially helpful—same evidence discipline.

In overview and theme titles, stay cohort-level (no reviewer names) unless the overview references "some reviewers" patterns.
In reviewersNeedingFocus and exemplaryReviewers you **must** use exact roster labels and sample_ids.

Output ONLY valid JSON matching the schema in the user message — no markdown fences or commentary outside the JSON object.`;

  const projectScope =
    cohort.projectFilter === "all"
      ? "all imported projects"
      : `project "${newUsersReportProjectLabel(cohort.projectFilter)}" only`;

  const outcomeSummary = [
    `approved: ${cohort.aggregate.approved}`,
    `rejected: ${cohort.aggregate.rejected}`,
    `unknown: ${cohort.aggregate.unknown}`,
    `top_10% rated prompts: ${cohort.aggregate.top10}`,
    `bottom_10% rated prompts: ${cohort.aggregate.bottom10}`,
  ].join(", ");

  const sampleBlocks = samples.map((item, index) =>
    formatFeedbackSampleBlock(item, `s${index + 1}`),
  );

  const user = [
    `Cohort: ${cohort.cohortUserCount} writers joined within the last ${cohort.maxJoinDays} days. Task/feedback scope: ${projectScope}.`,
    `Total QA feedback rows on cohort tasks (any lifecycle): ${cohort.aggregate.totalFeedback}. Outcomes: ${outcomeSummary}.`,
    "",
    formatReviewerStatsForCoachingPrompt(reviewerStats),
    "",
    formatReviewerDigests(cohort.items, reviewerStats),
    "",
    `Sample feedback (${samples.length} of ${cohort.items.length}) — cite using sample_id (s1, s2, …):`,
    sampleBlocks.join("\n\n"),
    extra ? `\n\n## Additional operator context\n${extra}` : "",
    `\nReturn ONLY this JSON shape (no other keys, no trailing commas):
{
  "overview": string,
  "strengths": [{
    "title": string,
    "body": string,
    "evidence": [{ "sampleId": string, "taskKey": string|null, "reviewerLabel": string, "quote": string, "note": string }]
  }],
  "improvements": [{
    "title": string,
    "body": string,
    "evidence": [{ "sampleId": string, "taskKey": string|null, "reviewerLabel": string, "quote": string, "note": string }],
    "strongerAlternative": string
  }],
  "reviewersNeedingFocus": [{
    "reviewerLabel": string,
    "summary": string,
    "coachingFocus": string,
    "evidenceQuotes": [{ "sampleId": string, "taskKey": string|null, "qaOutcome": "approved"|"rejected"|"unknown", "quote": string, "issue": string }],
    "concreteActions": string[]
  }],
  "exemplaryReviewers": [{
    "reviewerLabel": string,
    "summary": string,
    "exemplarNote": string,
    "evidenceQuotes": [{ "sampleId": string, "taskKey": string|null, "qaOutcome": "approved"|"rejected"|"unknown", "quote": string, "issue": string }],
    "concreteActions": string[]
  }]
}`,
    `Provide 3–4 strengths and 3–4 improvements. Each body is 2–3 sentences; evidence.note is 1 sentence on why this quote matters.`,
    `Name 1–4 reviewers in reviewersNeedingFocus and 1–4 in exemplaryReviewers when supported (exact labels; sample_ids required in evidenceQuotes).`,
  ].join("\n");

  const completion = await chatCompletionCreateAudited(
    llm,
    "new-users-feedback-coaching",
    {
      model: getChatModel(llm),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0.2,
      max_tokens: 5000,
      ...(supportsChatJsonObjectResponseFormat(llm)
        ? { response_format: { type: "json_object" } as const }
        : {}),
    },
  );

  const raw = completion.choices[0]?.message?.content;
  if (!raw?.trim()) {
    throw new Error("Empty response from model.");
  }

  let report: NewUsersFeedbackCoachingReport;
  try {
    report = newUsersFeedbackCoachingSchema.parse(parseLlmJsonObject(raw));
  } catch (e) {
    const detail = e instanceof Error ? e.message : "invalid JSON";
    throw new Error(`Could not parse feedback coaching output: ${detail}`);
  }
  return {
    report,
    feedbackCount: cohort.items.length,
    samplesUsed: samples.length,
  };
}
