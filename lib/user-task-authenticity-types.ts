/** Client-safe types and helpers (no Node fs / Prisma / LLM imports). */

export type UserTaskAuthenticityRisk = "low" | "medium" | "high";
export type UserTaskAuthenticityAhtFeasibility =
  | "yes"
  | "borderline"
  | "no"
  | "unknown";

export type UserTaskAuthenticityLlmTask = {
  id: string;
  risk: UserTaskAuthenticityRisk;
  ai_generated: number;
  templated: number;
  similar: number;
  translated: number;
  aht_feasibility: UserTaskAuthenticityAhtFeasibility;
  aht_rationale: string;
  rationale: string;
  ai_generated_rationale: string;
  ai_generated_evidence: string[];
  evidence: string[];
};

export type UserTaskAuthenticityLlmSummary = {
  overall_risk: UserTaskAuthenticityRisk;
  rationale: string;
  recommendations: string[];
};

export type UserTaskAuthenticityLlmReview = UserTaskAuthenticityLlmTask & {
  model: string;
  modelIndex: number;
};

export type UserTaskAuthenticityInputTask = {
  id: string;
  sourceIndex: number;
  text: string;
  title: string | null;
  createdBy: string | null;
  project: string | null;
  environment: string | null;
  createdAtIso: string | null;
  /** Fleet `task_lifecycle_status` when known (extended offboarding reports). */
  lifecycleStatus?: string | null;
};

export type UserTaskAuthenticityUserOption = {
  id: string;
  label: string;
  taskCount: number;
};

export const USER_TASK_AUTHENTICITY_UNKNOWN_AUTHOR_ID = "__unknown__";

/** Max prompts loaded for review when no author filter is applied. */
export const USER_TASK_AUTHENTICITY_UNFILTERED_LOAD_LIMIT = 750;

/** Max prompts loaded per author-filtered review. */
export const USER_TASK_AUTHENTICITY_FILTERED_LOAD_LIMIT = 2_000;

/** Above this count, skip pairwise nearest-neighbor similarity (O(n²)). */
export const USER_TASK_AUTHENTICITY_PAIRWISE_SIMILARITY_LIMIT = 250;

export type UserTaskAuthenticityAht = {
  raw: string;
  seconds: number | null;
};

export type UserTaskAuthenticitySignal = {
  kind: "ai_generated" | "templated" | "similar" | "translated";
  score: number;
  label: string;
  evidence: string[];
};

export type UserTaskAuthenticityTaskResult = {
  id: string;
  sourceIndex: number;
  title: string | null;
  createdBy: string | null;
  project: string | null;
  environment: string | null;
  createdAtIso: string | null;
  /** Fleet `task_lifecycle_status` when known (extended offboarding reports). */
  lifecycleStatus?: string | null;
  aht: UserTaskAuthenticityAht | null;
  text: string;
  textPreview: string;
  deterministicScore: number;
  risk: UserTaskAuthenticityRisk;
  signals: UserTaskAuthenticitySignal[];
  nearestNeighbor: {
    id: string;
    score: number;
  } | null;
  templateGroupSize: number;
  llm: UserTaskAuthenticityLlmTask | null;
  llmReviews: UserTaskAuthenticityLlmReview[];
};

export type UserTaskAuthenticityDataSource = {
  kind: "prompt_library";
  /** Rows in the Prompt table. */
  promptCount: number;
  /** Prompts with non-empty body text included in the review. */
  loadedTaskCount: number;
  /** Distinct authors from `extra.created_by` (plus unknown when missing). */
  authorCount: number;
  skippedEmptyBody: number;
  /** True when more prompts exist than were loaded for analysis. */
  truncated: boolean;
  /** Cap applied for this load (author filter raises the cap). */
  loadLimit: number;
};

export type UserTaskAuthenticityAnalysis = {
  dataSource: UserTaskAuthenticityDataSource;
  loadError: string | null;
  runLlm: boolean;
  llmError: string | null;
  llmModel: string | null;
  llmModels: string[];
  llmTaskLimit: number;
  llmSkippedTaskCount: number;
  tasks: UserTaskAuthenticityTaskResult[];
  summary: {
    total: number;
    highRisk: number;
    mediumRisk: number;
    lowRisk: number;
    withLlm: number;
    averageDeterministicScore: number | null;
    topSignals: Array<{ kind: UserTaskAuthenticitySignal["kind"]; count: number }>;
    llmSummary: UserTaskAuthenticityLlmSummary | null;
  };
};

export function parseUserTaskAuthenticityUserIds(
  raw: string | string[] | undefined,
): string[] {
  const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return [
    ...new Set(
      values
        .flatMap((value) => value.split(","))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}

export function collectUserTaskAuthenticityUserOptions(
  tasks: Array<{ createdBy: string | null }>,
  nameByUserId: Map<string, string>,
): UserTaskAuthenticityUserOption[] {
  const counts = new Map<string, number>();
  let unknownCount = 0;
  for (const task of tasks) {
    const id = task.createdBy?.trim();
    if (!id) {
      unknownCount += 1;
      continue;
    }
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  const options = [...counts.entries()]
    .map(([id, taskCount]) => ({
      id,
      label: nameByUserId.get(id.toLowerCase()) ?? id,
      taskCount,
    }))
    .sort(
      (a, b) =>
        a.label.localeCompare(b.label, undefined, { sensitivity: "base" }) ||
        a.id.localeCompare(b.id),
    );

  if (unknownCount > 0) {
    options.push({
      id: USER_TASK_AUTHENTICITY_UNKNOWN_AUTHOR_ID,
      label: "Unknown author",
      taskCount: unknownCount,
    });
  }

  return options;
}

export function filterUserTaskAuthenticityTasks<
  T extends { createdBy: string | null },
>(tasks: T[], userIds: string[] | undefined): T[] {
  if (!userIds?.length) return tasks;
  const selected = new Set(userIds);
  const includeUnknown = selected.has(USER_TASK_AUTHENTICITY_UNKNOWN_AUTHOR_ID);
  return tasks.filter((task) => {
    const id = task.createdBy?.trim();
    if (!id) return includeUnknown;
    return selected.has(id);
  });
}
