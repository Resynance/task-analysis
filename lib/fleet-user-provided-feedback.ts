import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";
import { flattenFleetUserEvalTask } from "@/lib/fleet-user-eval-tasks";
import { FLEET_TASK_PROJECT_TARGET_SCENARIO_SELECT } from "@/lib/fleet-task-scenario";
import {
  promptQualityRatingFromFeedbackData,
  rejectionReasonFromFeedbackData,
  stringFieldFromFeedbackData,
  type FleetTaskFeedbackItem,
} from "@/lib/fleet-recent-task-timeline";

/** Supabase select for QA feedback authored by a user (matches Fleet expert profile activity). */
export const USER_PROVIDED_QA_FEEDBACK_SELECT =
  "id,eval_task_id,created_at,feedback_content,feedback_data,qa_tool_use_workflow," +
  "is_positive_feedback,is_admin_feedback,is_system_feedback,created_by," +
  "proposed_prompt_changes,proposed_verifier_changes," +
  "eval_tasks!eval_task_qa_feedback_eval_task_id_fkey(" +
  "id,key,env_key,task_lifecycle_status,task_project_target_id," +
  `task_project_targets(${FLEET_TASK_PROJECT_TARGET_SCENARIO_SELECT})` +
  ")";

export type UserProvidedQaFeedbackVerdictFilter = "all" | "approved" | "rejected";

export type FetchUserProvidedQaFeedbackOptions = {
  pageSize?: number;
  /** Exclude system-generated feedback rows (default true). */
  excludeSystem?: boolean;
  /** Exclude admin feedback rows (default false). */
  excludeAdmin?: boolean;
  verdict?: UserProvidedQaFeedbackVerdictFilter;
  createdAfter?: string;
  createdBefore?: string;
};

export type FleetUserProvidedQaFeedbackRow = FleetTaskFeedbackItem & {
  evalTaskId: string | null;
  taskKey: string | null;
  taskLifecycleStatus: string | null;
  projectName: string | null;
  projectKey: string | null;
  taskScenarioId: number | null;
  scenarioTitle: string | null;
  userStory: string | null;
  envKey: string | null;
  feedbackData: unknown;
  qaToolUseWorkflow: unknown;
  proposedPromptChanges: string | null;
  proposedVerifierChanges: unknown;
};

type RawEvalTaskEmbed = {
  id?: string;
  key?: string | null;
  env_key?: string | null;
  task_lifecycle_status?: string | null;
  task_project_target_id?: string | null;
  task_project_targets?:
    | {
        id?: string;
        project_id?: string;
        task_projects?: {
          id?: string;
          name?: string | null;
          project_key?: string | null;
        } | null;
      }
    | null;
};

type RawProvidedFeedbackRow = {
  id?: number;
  eval_task_id?: string | null;
  created_at?: string | null;
  feedback_content?: string | null;
  feedback_data?: unknown;
  qa_tool_use_workflow?: unknown;
  is_positive_feedback?: boolean | null;
  is_admin_feedback?: boolean | null;
  is_system_feedback?: boolean | null;
  created_by?: string | null;
  proposed_prompt_changes?: string | null;
  proposed_verifier_changes?: unknown;
  eval_tasks?: RawEvalTaskEmbed | RawEvalTaskEmbed[] | null;
};

function firstEmbed<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export function buildUserProvidedQaFeedbackPageUrl(
  restBase: string,
  userId: string,
  options: {
    select?: string;
    limit?: number;
    offset?: number;
    verdict?: UserProvidedQaFeedbackVerdictFilter;
    createdAfter?: string;
    createdBefore?: string;
  } = {},
): string {
  const params = new URLSearchParams();
  params.set(
    "select",
    options.select ?? USER_PROVIDED_QA_FEEDBACK_SELECT,
  );
  params.set("created_by", `eq.${userId}`);
  params.set("order", "created_at.desc");
  params.set("limit", String(options.limit ?? 1000));
  params.set("offset", String(options.offset ?? 0));

  if (options.verdict === "approved") {
    params.set("is_positive_feedback", "eq.true");
  } else if (options.verdict === "rejected") {
    params.set("is_positive_feedback", "eq.false");
  }

  if (options.createdAfter?.trim()) {
    params.set("created_at", `gte.${options.createdAfter.trim()}`);
  }
  if (options.createdBefore?.trim()) {
    params.append("created_at", `lte.${options.createdBefore.trim()}`);
  }

  return `${restBase}/eval_task_qa_feedback?${params.toString()}`;
}

export function buildUserProvidedQaFeedbackCountUrl(
  restBase: string,
  userId: string,
  options: Pick<
    FetchUserProvidedQaFeedbackOptions,
    "verdict" | "createdAfter" | "createdBefore" | "excludeSystem" | "excludeAdmin"
  > = {},
): string {
  const params = new URLSearchParams();
  params.set("select", "id");
  params.set("created_by", `eq.${userId}`);

  if (options.verdict === "approved") {
    params.set("is_positive_feedback", "eq.true");
  } else if (options.verdict === "rejected") {
    params.set("is_positive_feedback", "eq.false");
  }

  if (options.excludeSystem !== false) {
    params.set("is_system_feedback", "eq.false");
  }
  if (options.excludeAdmin) {
    params.set("is_admin_feedback", "eq.false");
  }

  if (options.createdAfter?.trim()) {
    params.set("created_at", `gte.${options.createdAfter.trim()}`);
  }
  if (options.createdBefore?.trim()) {
    params.append("created_at", `lte.${options.createdBefore.trim()}`);
  }

  return `${restBase}/eval_task_qa_feedback?${params.toString()}`;
}

/** Parse Supabase `Content-Range: 0-97/98` total count. */
export function parseSupabaseContentRangeTotal(contentRange: string | null): number | null {
  if (!contentRange?.trim()) return null;
  const match = contentRange.trim().match(/\/(\d+)$/);
  if (!match) return null;
  const total = Number(match[1]);
  return Number.isFinite(total) ? total : null;
}

export function flattenUserProvidedQaFeedbackRow(
  row: RawProvidedFeedbackRow,
): FleetUserProvidedQaFeedbackRow | null {
  if (typeof row.id !== "number") return null;

  const base: FleetTaskFeedbackItem = {
    kind: "feedback",
    id: row.id,
    createdAt: row.created_at ?? null,
    feedbackContent: row.feedback_content?.trim()
      ? row.feedback_content.trim()
      : null,
    isPositive: row.is_positive_feedback === true,
    isAdmin: row.is_admin_feedback === true,
    isSystem: row.is_system_feedback === true,
    createdBy: row.created_by?.trim() ? row.created_by.trim() : null,
    rejectionReasonLabel: rejectionReasonFromFeedbackData(row.feedback_data),
    promptQualityRating: promptQualityRatingFromFeedbackData(row.feedback_data),
    attemptedActions: stringFieldFromFeedbackData(row.feedback_data, "attempted_actions"),
    taskFeedbackDetail: stringFieldFromFeedbackData(row.feedback_data, "task_feedback"),
    generalFeedback: stringFieldFromFeedbackData(row.feedback_data, "general_feedback"),
  };

  const taskEmbed = firstEmbed(row.eval_tasks);
  const taskFlat = taskEmbed?.id
    ? flattenFleetUserEvalTask({
        id: taskEmbed.id,
        key: taskEmbed.key ?? null,
        env_key: taskEmbed.env_key ?? null,
        task_lifecycle_status: taskEmbed.task_lifecycle_status ?? null,
        created_at: null,
        task_project_target_id: taskEmbed.task_project_target_id ?? null,
        task_project_targets: taskEmbed.task_project_targets ?? null,
      })
    : null;

  return {
    ...base,
    evalTaskId:
      row.eval_task_id?.trim() ||
      taskFlat?.id ||
      null,
    taskKey: taskFlat?.key ?? null,
    taskLifecycleStatus: taskFlat?.task_lifecycle_status ?? null,
    projectName: taskFlat?.project_name ?? null,
    projectKey: taskFlat?.project_key ?? null,
    taskScenarioId: taskFlat?.taskScenarioId ?? null,
    scenarioTitle: taskFlat?.scenarioTitle ?? null,
    userStory: taskFlat?.userStory ?? null,
    envKey: taskFlat?.env_key ?? null,
    feedbackData: row.feedback_data ?? null,
    qaToolUseWorkflow: row.qa_tool_use_workflow ?? null,
    proposedPromptChanges: row.proposed_prompt_changes?.trim()
      ? row.proposed_prompt_changes.trim()
      : null,
    proposedVerifierChanges: row.proposed_verifier_changes ?? null,
  };
}

function passesClientFilters(
  row: FleetUserProvidedQaFeedbackRow,
  options: FetchUserProvidedQaFeedbackOptions,
): boolean {
  if (options.excludeSystem !== false && row.isSystem) return false;
  if (options.excludeAdmin && row.isAdmin) return false;
  return true;
}

async function supabaseGet<T>(url: string, opts: FleetSupabaseClientOptions): Promise<T> {
  const res = await fetch(url, {
    headers: {
      accept: "application/json",
      apikey: opts.config.anonKey,
      authorization: `Bearer ${opts.accessToken}`,
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Supabase GET ${res.status}: ${body.slice(0, 400)}`);
  }
  return (await res.json()) as T;
}

export async function fetchUserProvidedQaFeedbackPage(
  opts: FleetSupabaseClientOptions,
  userId: string,
  options: FetchUserProvidedQaFeedbackOptions & {
    limit?: number;
    offset?: number;
  } = {},
): Promise<FleetUserProvidedQaFeedbackRow[]> {
  const url = buildUserProvidedQaFeedbackPageUrl(opts.config.restBase, userId, {
    limit: options.limit ?? options.pageSize ?? 1000,
    offset: options.offset ?? 0,
    verdict: options.verdict,
    createdAfter: options.createdAfter,
    createdBefore: options.createdBefore,
  });

  const page = await supabaseGet<RawProvidedFeedbackRow[]>(url, opts);
  return page
    .map(flattenUserProvidedQaFeedbackRow)
    .filter((row): row is FleetUserProvidedQaFeedbackRow => row !== null)
    .filter((row) => passesClientFilters(row, options));
}

/** Paginate all QA feedback rows authored by a Fleet user (expert profile → Activity → approved/rejected). */
export async function fetchAllUserProvidedQaFeedback(
  opts: FleetSupabaseClientOptions,
  userId: string,
  options: FetchUserProvidedQaFeedbackOptions = {},
): Promise<FleetUserProvidedQaFeedbackRow[]> {
  const pageSize = options.pageSize ?? 1000;
  const all: FleetUserProvidedQaFeedbackRow[] = [];
  let offset = 0;

  for (;;) {
    const page = await fetchUserProvidedQaFeedbackPage(opts, userId, {
      ...options,
      pageSize,
      limit: pageSize,
      offset,
    });
    all.push(...page);
    if (page.length < pageSize) break;
    offset += pageSize;
  }

  return all;
}

/** Count QA feedback rows (matches Fleet expert profile → QA Stats → Reviews Completed). */
export async function fetchUserProvidedQaFeedbackCount(
  opts: FleetSupabaseClientOptions,
  userId: string,
  options: FetchUserProvidedQaFeedbackOptions = {},
): Promise<number> {
  const url = buildUserProvidedQaFeedbackCountUrl(opts.config.restBase, userId, options);
  const res = await fetch(url, {
    headers: {
      accept: "application/json",
      apikey: opts.config.anonKey,
      authorization: `Bearer ${opts.accessToken}`,
      Prefer: "count=exact",
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Supabase count ${res.status}: ${body.slice(0, 400)}`);
  }
  const total = parseSupabaseContentRangeTotal(res.headers.get("content-range"));
  if (total == null) {
    throw new Error("Supabase count response missing Content-Range total.");
  }
  return total;
}

export function summarizeUserProvidedQaFeedback(
  rows: FleetUserProvidedQaFeedbackRow[],
): {
  total: number;
  approvedCount: number;
  rejectedCount: number;
  systemCount: number;
  adminCount: number;
} {
  let approvedCount = 0;
  let rejectedCount = 0;
  let systemCount = 0;
  let adminCount = 0;

  for (const row of rows) {
    if (row.isPositive) approvedCount += 1;
    else rejectedCount += 1;
    if (row.isSystem) systemCount += 1;
    if (row.isAdmin) adminCount += 1;
  }

  return {
    total: rows.length,
    approvedCount,
    rejectedCount,
    systemCount,
    adminCount,
  };
}
