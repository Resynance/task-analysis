import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";
import {
  buildTaskVersionFeedbackTimeline,
  promptQualityRatingFromFeedbackData,
  rejectionReasonFromFeedbackData,
  type FleetRecentTaskTimelineEntry,
  type FleetTaskFeedbackItem,
  type FleetTaskVersionItem,
} from "@/lib/fleet-recent-task-timeline";
import { flattenFleetUserEvalTask } from "@/lib/fleet-user-eval-tasks";
import { isProductionTaskLifecycleStatus } from "@/lib/task-lifecycle";

export const FLEET_RECENT_TASKS_LIMIT = 10;
const RECENT_TASKS_PAGE_SIZE = 50;
const RECENT_TASKS_MAX_PAGES = 20;

export type FleetRecentTaskSummary = {
  id: string;
  key: string | null;
  taskLifecycleStatus: string | null;
  taskModality: string | null;
  createdAt: string | null;
  envKey: string | null;
  projectName: string | null;
  projectKey: string | null;
  currentVersionNo: number | null;
  versionCount: number;
  feedbackCount: number;
  timeline: FleetRecentTaskTimelineEntry[];
};

const RECENT_TASK_SELECT =
  "id,key,task_lifecycle_status,task_modality,created_at,current_version_id,task_project_target_id," +
  "eval_task_versions!eval_tasks_current_version_fk(id,env_key,version_no)," +
  "task_project_targets(id,project_id,task_projects(id,name,project_key))," +
  "eval_task_qa_feedback!eval_task_qa_feedback_eval_task_id_fkey(" +
  "id,feedback_content,feedback_data,qa_tool_use_workflow,is_positive_feedback,is_admin_feedback,is_system_feedback,created_at,created_by" +
  ")";

const ALL_VERSIONS_SELECT =
  "id,task_id,prompt,env_key,version_no,metadata,factual_answer,created_at";

type RawEvalVersion = {
  id?: string;
  prompt?: string | null;
  env_key?: string | null;
  version_no?: number | null;
  metadata?: unknown;
  factual_answer?: unknown;
  created_at?: string | null;
  task_id?: string;
};

type RawQaFeedback = {
  id?: number;
  feedback_content?: string | null;
  feedback_data?: unknown;
  qa_tool_use_workflow?: unknown;
  is_positive_feedback?: boolean | null;
  is_admin_feedback?: boolean | null;
  is_system_feedback?: boolean | null;
  created_at?: string | null;
  created_by?: string | null;
};

type RawRecentTaskRow = {
  id: string;
  key?: string | null;
  task_lifecycle_status?: string | null;
  task_modality?: string | null;
  created_at?: string | null;
  current_version_id?: string | null;
  eval_task_versions?: RawEvalVersion | null;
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
  eval_task_qa_feedback?: RawQaFeedback[] | null;
};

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

function versionNoFromRaw(version: RawEvalVersion | null | undefined): number | null {
  return typeof version?.version_no === "number" && Number.isFinite(version.version_no)
    ? version.version_no
    : null;
}

function flattenFeedback(row: RawQaFeedback): FleetTaskFeedbackItem | null {
  if (typeof row.id !== "number") return null;
  return {
    kind: "feedback",
    id: row.id,
    createdAt: row.created_at ?? null,
    feedbackContent: row.feedback_content?.trim() ? row.feedback_content.trim() : null,
    isPositive: row.is_positive_feedback === true,
    isAdmin: row.is_admin_feedback === true,
    isSystem: row.is_system_feedback === true,
    createdBy: row.created_by?.trim() ? row.created_by.trim() : null,
    rejectionReasonLabel: rejectionReasonFromFeedbackData(row.feedback_data),
    promptQualityRating: promptQualityRatingFromFeedbackData(row.feedback_data),
  };
}

function flattenVersion(row: RawEvalVersion): FleetTaskVersionItem | null {
  const id = row.id?.trim();
  if (!id) return null;
  return {
    kind: "version",
    versionId: id,
    versionNo: versionNoFromRaw(row),
    createdAt: row.created_at ?? null,
    envKey: row.env_key?.trim() ? row.env_key.trim() : null,
    prompt: row.prompt?.trim() ? row.prompt.trim() : null,
    metadata: row.metadata ?? null,
  };
}

async function fetchAllVersionsForTaskIds(
  opts: FleetSupabaseClientOptions,
  taskIds: string[],
): Promise<Map<string, FleetTaskVersionItem[]>> {
  const unique = [...new Set(taskIds.map((id) => id.trim()).filter(Boolean))];
  const byTaskId = new Map<string, FleetTaskVersionItem[]>();
  if (unique.length === 0) return byTaskId;

  const chunkSize = 20;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const inList = chunk.map((id) => encodeURIComponent(id)).join(",");
    const url =
      `${opts.config.restBase}/eval_task_versions?` +
      `select=${encodeURIComponent(ALL_VERSIONS_SELECT)}` +
      `&task_id=in.(${inList})` +
      `&order=version_no.asc`;

    const rows = await supabaseGet<RawEvalVersion[]>(url, opts);
    for (const row of rows) {
      const taskId = row.task_id?.trim();
      const version = flattenVersion(row);
      if (!taskId || !version) continue;
      const key = taskId.toLowerCase();
      const list = byTaskId.get(key) ?? [];
      list.push(version);
      byTaskId.set(key, list);
    }
  }

  return byTaskId;
}

function buildRecentTaskSummary(
  row: RawRecentTaskRow,
  versions: FleetTaskVersionItem[],
  feedback: FleetTaskFeedbackItem[],
): FleetRecentTaskSummary {
  const base = flattenFleetUserEvalTask(row);
  const currentVersionNo = versionNoFromRaw(row.eval_task_versions ?? null);
  const timeline = buildTaskVersionFeedbackTimeline(versions, feedback);

  return {
    id: base.id,
    key: base.key,
    taskLifecycleStatus: base.task_lifecycle_status,
    taskModality: row.task_modality?.trim() ? row.task_modality.trim() : null,
    createdAt: base.created_at,
    envKey: base.env_key,
    projectName: base.project_name,
    projectKey: base.project_key,
    currentVersionNo,
    versionCount: versions.length,
    feedbackCount: feedback.length,
    timeline,
  };
}

async function fetchRecentProductionTaskRows(
  opts: FleetSupabaseClientOptions,
  userId: string,
  limit: number,
): Promise<RawRecentTaskRow[]> {
  const productionRows: RawRecentTaskRow[] = [];
  let offset = 0;

  for (let pageIndex = 0; pageIndex < RECENT_TASKS_MAX_PAGES; pageIndex++) {
    const url =
      `${opts.config.restBase}/eval_tasks?` +
      `select=${encodeURIComponent(RECENT_TASK_SELECT)}` +
      `&created_by=eq.${encodeURIComponent(userId)}` +
      `&order=created_at.desc` +
      `&limit=${RECENT_TASKS_PAGE_SIZE}` +
      `&offset=${offset}`;

    const page = await supabaseGet<RawRecentTaskRow[]>(url, opts);
    if (page.length === 0) break;

    for (const row of page) {
      if (!isProductionTaskLifecycleStatus(row.task_lifecycle_status)) continue;
      productionRows.push(row);
      if (productionRows.length >= limit) return productionRows;
    }

    if (page.length < RECENT_TASKS_PAGE_SIZE) break;
    offset += RECENT_TASKS_PAGE_SIZE;
  }

  return productionRows;
}

function summariesFromTaskRows(
  opts: FleetSupabaseClientOptions,
  rows: RawRecentTaskRow[],
): Promise<FleetRecentTaskSummary[]> {
  if (rows.length === 0) return Promise.resolve([]);
  const taskIds = rows.map((row) => row.id);
  return fetchAllVersionsForTaskIds(opts, taskIds).then((versionsByTaskId) =>
    rows.map((row) => {
      const versions = versionsByTaskId.get(row.id.toLowerCase()) ?? [];
      const feedback = (row.eval_task_qa_feedback ?? [])
        .map(flattenFeedback)
        .filter((item): item is FleetTaskFeedbackItem => item != null);
      return buildRecentTaskSummary(row, versions, feedback);
    }),
  );
}

/** Load full version + QA feedback history for specific eval tasks (any lifecycle). */
export async function fetchEvalTasksWithHistoryByIds(
  opts: FleetSupabaseClientOptions,
  taskIds: string[],
): Promise<FleetRecentTaskSummary[]> {
  const unique = [...new Set(taskIds.map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) return [];

  const rows: RawRecentTaskRow[] = [];
  const chunkSize = 20;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const inList = chunk.map((id) => encodeURIComponent(id)).join(",");
    const url =
      `${opts.config.restBase}/eval_tasks?` +
      `select=${encodeURIComponent(RECENT_TASK_SELECT)}` +
      `&id=in.(${inList})`;

    const page = await supabaseGet<RawRecentTaskRow[]>(url, opts);
    rows.push(...page);
  }

  const order = new Map(unique.map((id, index) => [id.toLowerCase(), index]));
  rows.sort(
    (a, b) =>
      (order.get(a.id.toLowerCase()) ?? 999) - (order.get(b.id.toLowerCase()) ?? 999),
  );

  return summariesFromTaskRows(opts, rows);
}

export async function fetchRecentEvalTasksWithHistory(
  opts: FleetSupabaseClientOptions,
  userId: string,
  limit = FLEET_RECENT_TASKS_LIMIT,
): Promise<FleetRecentTaskSummary[]> {
  const rows = await fetchRecentProductionTaskRows(opts, userId, limit);
  return summariesFromTaskRows(opts, rows);
}
