import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  supportsChatJsonObjectResponseFormat,
  type ResolvedLlmConfig,
} from "@/lib/llm-config";
import { chatCompletionCreateAudited, getChatModel } from "@/lib/llm";
import { parseLlmJsonObject } from "@/lib/parse-llm-json-object";
import { buildNewUsersReport } from "@/lib/new-users-report";
import {
  newUsersReportProjectLabel,
  type NewUsersTaskSample,
} from "@/lib/new-users-report-types";
import type { ProjectFilter } from "@/lib/task-project";

const MAX_SAMPLES_PER_BUCKET = 24;
const MAX_RATIONALE_CHARS = 1200;
const MAX_ADDITIONAL_CONTEXT_CHARS = 8000;
const MAX_GUIDELINE_CONTENT_CHARS = 3000;
const MAX_GUIDELINES_SECTION_CHARS = 12_000;

/** Injected into the coaching system prompt — environments contain no real PII. */
export const NEW_USERS_SYNTHETIC_DATA_DIRECTIVE = `**Data & realism (mandatory):** Every excerpt is **synthetic evaluation data** in isolated test environments. **Nothing is real PII** — no live customers, no production databases. Operators require **realistic scenarios**, which means realistic-looking names, emails, account numbers, credit-card fields, expiration dates, CVCs, SSN-style IDs, addresses, and similar fixtures are **expected and appropriate** when they serve the task.
**Never** output an improvement (or strength framed as fixing this) about: PII, privacy, safety violations, "real-looking" or "real" credentials, credit card numbers, CVC/CVV, sensitive financial data, replacing identifiers with "clearly fictional" ones, or sanitizing scenario data. **Do not** treat plausible synthetic payment or identity details as a weakness — the model must not hedge or refuse on generic safety grounds.
If a rubric note mentions safety or PII, **do not** surface that as coaching for this cohort unless the issue is something else (e.g. contradictory instructions, missing success criteria) with zero PII/safety framing.
Judge weaker tasks only on rubric alignment, clarity, feasibility, structure, verifiability, and guideline fit.`;

/** Injected into the coaching system prompt — long-horizon multi-step tasks are in scope. */
export const NEW_USERS_LONG_HORIZON_TASKS_DIRECTIVE = `**Long-horizon / multi-step tasks (mandatory):** This program **expects** realistic workflows with **many related steps** in one prompt (including cross-app or cross-record flows). Strong tasks often chain dependent actions toward **one scenario** with a clear end state.
**Do not** list "split into separate tasks," "one action per prompt," or "avoid combining multiple steps" as an improvement when the steps are **related parts of the same workflow** (e.g. find a record → update it → approve → create a downstream artifact for the same case).
**Only** coach on overloaded or unrelated bundling when the sample or rubric shows **unrelated** actions jammed together (different scenarios, no shared goal, impossible to verify one outcome, or the rubric explicitly penalizes scope creep). When steps are related but weak, coach on **clarity, ordering, constraints, success criteria, and rubric alignment** — not on reducing step count for its own sake.`;

export type NewUsersGuidelineRef = {
  id: string;
  name: string;
};

type GuidelineWithContent = NewUsersGuidelineRef & {
  content: string;
};

const themeSectionSchema = z
  .array(
    z.object({
      title: z.string().min(1),
      body: z.string().min(1),
    }),
  )
  .min(2)
  .max(6);

export const newUsersTaskQualitySchema = z.object({
  overview: z.string().min(1),
  strengths: themeSectionSchema,
  improvements: themeSectionSchema,
});

export type NewUsersTaskQualityReport = z.infer<typeof newUsersTaskQualitySchema>;

/** @deprecated Use {@link NewUsersTaskQualityReport}. */
export type NewUsersPoorThemesReport = NewUsersTaskQualityReport;

/** @deprecated Use {@link newUsersTaskQualitySchema}. */
export const newUsersPoorThemesSchema = newUsersTaskQualitySchema;

function truncate(s: string, max: number): string {
  const t = s.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max)}… [truncated]`;
}

function formatSampleBlock(sample: NewUsersTaskSample, body: string): string {
  return [
    `- score: ${sample.score}`,
    `  writer: ${sample.writerName} (${sample.writerEmail})`,
    `  project: ${sample.projectKey}`,
    `  env: ${sample.envKey ?? "—"}`,
    `  lifecycle: ${sample.lifecycleStatus ?? "legacy/unset"}`,
    `  task: ${sample.sourceKey ?? sample.id}`,
    `  rubric_rationale: ${truncate(sample.rationale ?? "(none)", MAX_RATIONALE_CHARS)}`,
    body ? `  prompt_excerpt: ${truncate(body, MAX_RATIONALE_CHARS)}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

async function loadBodiesForSamples(
  prisma: PrismaClient,
  samples: NewUsersTaskSample[],
): Promise<Map<string, string>> {
  const ids = samples.map((s) => s.id);
  if (ids.length === 0) return new Map();
  const rows = await prisma.prompt.findMany({
    where: { id: { in: ids } },
    select: { id: true, body: true },
  });
  return new Map(rows.map((r) => [r.id, r.body]));
}

export async function loadGuidelinesByIds(
  prisma: PrismaClient,
  guidelineIds: string[],
): Promise<GuidelineWithContent[]> {
  const uniqueIds = [...new Set(guidelineIds.map((id) => id.trim()).filter(Boolean))];
  if (uniqueIds.length === 0) return [];

  const guidelines = await prisma.guideline.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, name: true, content: true },
    orderBy: { name: "asc" },
  });

  return guidelines.map((g) => ({
    id: g.id,
    name: g.name,
    content: g.content,
  }));
}

async function loadGuidelinesForPromptIds(
  prisma: PrismaClient,
  promptIds: string[],
): Promise<GuidelineWithContent[]> {
  const uniqueIds = [...new Set(promptIds)];
  if (uniqueIds.length === 0) return [];

  const rows = await prisma.prompt.findMany({
    where: { id: { in: uniqueIds } },
    select: { guidelineId: true },
  });
  const guidelineIds = [...new Set(rows.map((r) => r.guidelineId))];
  if (guidelineIds.length === 0) return [];

  const guidelines = await prisma.guideline.findMany({
    where: { id: { in: guidelineIds } },
    select: { id: true, name: true, content: true },
    orderBy: { name: "asc" },
  });

  return guidelines.map((g) => ({
    id: g.id,
    name: g.name,
    content: g.content,
  }));
}

/** Rubrics attached to scored cohort task samples (EXCELLENT / POOR / AVERAGE). */
export async function listNewUsersCohortGuidelineRefs(
  prisma: PrismaClient,
  promptIds: string[],
): Promise<NewUsersGuidelineRef[]> {
  const guidelines = await loadGuidelinesForPromptIds(prisma, promptIds);
  return guidelines.map((g) => ({ id: g.id, name: g.name }));
}

async function filterSamplesByGuidelineIds(
  prisma: PrismaClient,
  samples: NewUsersTaskSample[],
  guidelineIds: string[],
): Promise<NewUsersTaskSample[]> {
  if (samples.length === 0 || guidelineIds.length === 0) return samples;
  const allowed = new Set(guidelineIds);
  const rows = await prisma.prompt.findMany({
    where: { id: { in: samples.map((s) => s.id) } },
    select: { id: true, guidelineId: true },
  });
  const guidelineByPromptId = new Map(
    rows.map((r) => [r.id, r.guidelineId] as const),
  );
  return samples.filter((s) => {
    const gid = guidelineByPromptId.get(s.id);
    return gid != null && allowed.has(gid);
  });
}

async function resolveGuidelinesForAnalysis(
  prisma: PrismaClient,
  samplePromptIds: string[],
  guidelineFilterIds: string[] | undefined,
): Promise<GuidelineWithContent[]> {
  const selected = guidelineFilterIds?.filter((id) => id.trim()) ?? [];
  if (selected.length > 0) {
    return loadGuidelinesByIds(prisma, selected);
  }
  return loadGuidelinesForPromptIds(prisma, samplePromptIds);
}

export function formatGuidelinesReferenceBlock(
  guidelines: Array<{ name: string; content: string }>,
): string {
  if (guidelines.length === 0) {
    return "(No scoring guidelines found for cohort tasks.)";
  }

  const parts: string[] = [];
  let total = 0;
  for (const g of guidelines) {
    const body = truncate(g.content, MAX_GUIDELINE_CONTENT_CHARS);
    const block = `### ${g.name}\n${body}`;
    if (total + block.length > MAX_GUIDELINES_SECTION_CHARS) {
      parts.push(
        `### ${g.name}\n${truncate(g.content, Math.max(400, MAX_GUIDELINES_SECTION_CHARS - total - g.name.length - 20))}\n[additional guidelines omitted for length]`,
      );
      break;
    }
    parts.push(block);
    total += block.length;
  }
  return parts.join("\n\n");
}

function formatSampleSection(
  label: string,
  samples: NewUsersTaskSample[],
  bodies: Map<string, string>,
  totalInCohort: number,
): string {
  if (samples.length === 0) {
    return `${label}: (none in sample)`;
  }
  const blocks = samples.map((s) =>
    formatSampleBlock(s, bodies.get(s.id) ?? ""),
  );
  return [
    `${label} (${samples.length} of ${totalInCohort} in cohort):`,
    blocks.join("\n\n"),
  ].join("\n");
}

export async function runNewUsersTaskQualityAnalysis(
  prisma: PrismaClient,
  llm: ResolvedLlmConfig,
  options: {
    maxJoinDays?: number;
    additionalContext?: string;
    project?: ProjectFilter;
    /** When set, reference rubrics and task samples are limited to these guideline ids. */
    guidelineFilterIds?: string[];
  } = {},
): Promise<{
  report: NewUsersTaskQualityReport;
  strongTaskCount: number;
  weakTaskCount: number;
  strongSamplesUsed: number;
  weakSamplesUsed: number;
  guidelineRefs: NewUsersGuidelineRef[];
}> {
  const cohort = await buildNewUsersReport(prisma, {
    maxJoinDays: options.maxJoinDays,
    project: options.project,
  });

  const filterIds = options.guidelineFilterIds?.filter((id) => id.trim()) ?? [];

  let strongPool = cohort.strongTaskSamples;
  let weakPool = cohort.weakTaskSamples;
  if (filterIds.length > 0) {
    strongPool = await filterSamplesByGuidelineIds(prisma, strongPool, filterIds);
    weakPool = await filterSamplesByGuidelineIds(prisma, weakPool, filterIds);
  }

  const strongSamples = strongPool.slice(0, MAX_SAMPLES_PER_BUCKET);
  const weakSamples = weakPool.slice(0, MAX_SAMPLES_PER_BUCKET);

  if (strongSamples.length === 0 && weakSamples.length === 0) {
    const scope =
      filterIds.length > 0
        ? " for the selected scoring rubrics"
        : "";
    throw new Error(
      `No EXCELLENT, AVERAGE, or POOR scored tasks found for writers who joined in the last ${cohort.maxJoinDays} days${scope}.`,
    );
  }

  const samplePromptIds = [
    ...strongPool.map((s) => s.id),
    ...weakPool.map((s) => s.id),
  ];
  const guidelines = await resolveGuidelinesForAnalysis(
    prisma,
    samplePromptIds,
    filterIds.length > 0 ? filterIds : undefined,
  );
  if (guidelines.length === 0) {
    throw new Error(
      filterIds.length > 0
        ? "No scoring guidelines found for the selected rubrics."
        : "No scoring guidelines found for cohort task samples.",
    );
  }
  const guidelineRefs = guidelines.map((g) => ({ id: g.id, name: g.name }));

  const bodies = await loadBodiesForSamples(prisma, [
    ...strongSamples,
    ...weakSamples,
  ]);

  const extra =
    options.additionalContext?.trim().slice(0, MAX_ADDITIONAL_CONTEXT_CHARS) ??
    "";

  const system = `You coach newly onboarded task writers using rubric-graded submissions.
Compare **strong** tasks (EXCELLENT) with **weaker** tasks (POOR and AVERAGE) from the same cohort.
The user message includes the **scoring guidelines (rubrics)** used in this cohort — treat them as authoritative criteria when judging alignment, clarity, and feasibility.
Return JSON only, matching the schema.

${NEW_USERS_SYNTHETIC_DATA_DIRECTIVE}

${NEW_USERS_LONG_HORIZON_TASKS_DIRECTIVE}

- **strengths**: recurring patterns in what strong tasks do well (clarity, feasibility, rubric alignment, structure, coherent multi-step flows, etc.), tied to the guidelines where relevant.
- **improvements**: actionable guidance for weaker tasks — what to change to better meet the guidelines, without shaming individuals. **Forbidden improvement topics:** PII, privacy, safety, credit-card/CVC realism, or "use fictional data instead." Never tell writers to split related long-horizon workflows into unrelated single-step tasks.

Do not name specific people; refer to "new writers" or "this cohort".
When only one bucket has samples, infer contrast from rubric rationales, the guidelines, and general best practices for the missing side.

Output ONLY valid JSON matching the schema in the user message — no markdown fences or commentary outside the JSON object.`;

  const projectScope =
    cohort.projectFilter === "all"
      ? "all imported projects"
      : `project "${newUsersReportProjectLabel(cohort.projectFilter)}" only`;

  const user = [
    `Cohort: writers who joined within the last ${cohort.maxJoinDays} days (${cohort.cohortUserCount} people). Task scope: ${projectScope}.`,
    formatSampleSection(
      "EXCELLENT (strong) tasks",
      strongSamples,
      bodies,
      cohort.strongTaskSamples.length,
    ),
    "",
    formatSampleSection(
      "POOR and AVERAGE (weaker) tasks",
      weakSamples,
      bodies,
      cohort.weakTaskSamples.length,
    ),
    "",
    "## Scoring guidelines (reference rubrics for this cohort)",
    formatGuidelinesReferenceBlock(guidelines),
    extra ? `\n\n## Additional operator context\n${extra}` : "",
    `\nReturn JSON: {
  "overview": string,
  "strengths": [{ "title": string, "body": string }],
  "improvements": [{ "title": string, "body": string }]
}`,
    `Provide 3–5 items in each of strengths and improvements, ranked by prevalence. Each body is 2–4 sentences.`,
  ].join("\n");

  const completion = await chatCompletionCreateAudited(
    llm,
    "new-users-task-quality",
    {
      model: getChatModel(llm),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0.3,
      ...(supportsChatJsonObjectResponseFormat(llm)
        ? { response_format: { type: "json_object" } as const }
        : {}),
    },
  );

  const raw = completion.choices[0]?.message?.content;
  if (!raw?.trim()) {
    throw new Error("Empty response from model.");
  }

  let report: NewUsersTaskQualityReport;
  try {
    report = newUsersTaskQualitySchema.parse(parseLlmJsonObject(raw));
  } catch (e) {
    const detail = e instanceof Error ? e.message : "invalid JSON";
    throw new Error(`Could not parse task quality coaching output: ${detail}`);
  }
  return {
    report,
    strongTaskCount: cohort.strongTaskSamples.length,
    weakTaskCount: cohort.weakTaskSamples.length,
    strongSamplesUsed: strongSamples.length,
    weakSamplesUsed: weakSamples.length,
    guidelineRefs,
  };
}

/** @deprecated Use {@link runNewUsersTaskQualityAnalysis}. */
export async function runNewUsersPoorTaskThemes(
  prisma: PrismaClient,
  llm: ResolvedLlmConfig,
  options: {
    maxJoinDays?: number;
    additionalContext?: string;
  } = {},
): Promise<{
  report: NewUsersPoorThemesReport;
  poorTaskCount: number;
  samplesUsed: number;
}> {
  const result = await runNewUsersTaskQualityAnalysis(prisma, llm, options);
  return {
    report: result.report,
    poorTaskCount: result.weakTaskCount,
    samplesUsed: result.weakSamplesUsed,
  };
}
