import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";
import { problemCreationTimeSecondsFromMetadata } from "@/lib/fleet-expert-first-draft-aht";
import {
  FLEET_TASK_PROJECT_TARGET_SCENARIO_SELECT,
  scenarioFromRawTarget,
  type RawFleetTaskProjectTargetEmbed,
} from "@/lib/fleet-task-scenario";
import { revisionWriterNotesFromVersion } from "@/lib/fleet-recent-task-timeline";

export type FleetUserEvalTaskRow = {
  id: string;
  key: string | null;
  task_lifecycle_status: string | null;
  created_at: string | null;
  env_key: string | null;
  task_project_target_id: string | null;
  project_id: string | null;
  project_name: string | null;
  project_key: string | null;
  taskScenarioId: number | null;
  scenarioTitle: string | null;
  userStory: string | null;
  /** True when at least one QA feedback row exists on this task. */
  hasQaFeedback: boolean;
  /** Writer notes from revision versions (Fleet resubmission_notes / metadata). */
  writerNotes?: string | null;
  revisionWriterNotes?: FleetTaskRevisionWriterNote[];
};

export type FleetTaskRevisionWriterNote = {
  versionNo: number | null;
  notes: string;
};

export type FleetEvalTaskVersionPayload = {
  id: string;
  env_key: string | null;
  prompt: string | null;
  version_no: number | null;
  metadata: unknown;
  factual_answer: unknown;
};

export type FleetUserEvalTaskDetailRow = FleetUserEvalTaskRow & {
  evalVersionId: string | null;
  prompt: string | null;
  versionNo: number | null;
  metadata: unknown;
  factualAnswer: unknown;
  taskModality: string | null;
  createdBy: string | null;
  teamId: string | null;
};

const USER_TASK_SELECT =
  "id,key,env_key,task_lifecycle_status,created_at,task_project_target_id," +
  "eval_task_versions!eval_tasks_current_version_fk(id,env_key)," +
  `task_project_targets(${FLEET_TASK_PROJECT_TARGET_SCENARIO_SELECT}),` +
  "eval_task_qa_feedback!eval_task_qa_feedback_eval_task_id_fkey(id)";

/** Matches Fleet UI export: full current version + task fields for ingest. */
export const USER_TASK_INGEST_SELECT =
  "id,key,env_key,created_at,created_by,task_lifecycle_status,task_modality,team_id,task_project_target_id," +
  "eval_task_versions!eval_tasks_current_version_fk(id,prompt,env_key,version_no,metadata,factual_answer)," +
  `task_project_targets(${FLEET_TASK_PROJECT_TARGET_SCENARIO_SELECT}),` +
  "eval_task_qa_feedback!eval_task_qa_feedback_eval_task_id_fkey(id)";

const USER_TASK_DETAIL_SELECT = USER_TASK_INGEST_SELECT;

type RawEvalVersion = {
  id?: string;
  env_key?: string | null;
  prompt?: string | null;
  version_no?: number | null;
  metadata?: unknown;
  factual_answer?: unknown;
};

type RawEvalTaskVersionRow = RawEvalVersion & {
  task_id?: string;
};

type RawQaFeedbackRef = { id?: number | string | null };

type RawEvalTaskRow = {
  id: string;
  key?: string | null;
  env_key?: string | null;
  task_lifecycle_status?: string | null;
  created_at?: string | null;
  created_by?: string | null;
  task_modality?: string | null;
  task_project_target_id?: string | null;
  team_id?: string | null;
  eval_task_versions?: RawEvalVersion | null;
  task_project_targets?: RawFleetTaskProjectTargetEmbed | null;
  eval_task_qa_feedback?: RawQaFeedbackRef[] | null;
};

export function hasQaFeedbackFromRawRow(
  row: Pick<RawEvalTaskRow, "eval_task_qa_feedback">,
): boolean {
  const feedback = row.eval_task_qa_feedback;
  return Array.isArray(feedback) && feedback.length > 0;
}

export function flattenFleetUserEvalTask(row: RawEvalTaskRow): FleetUserEvalTaskRow {
  const version =
    row.eval_task_versions && typeof row.eval_task_versions === "object"
      ? row.eval_task_versions
      : null;
  const target =
    row.task_project_targets && typeof row.task_project_targets === "object"
      ? row.task_project_targets
      : null;
  const project =
    target?.task_projects && typeof target.task_projects === "object"
      ? target.task_projects
      : null;
  const scenario = scenarioFromRawTarget(target);

  return {
    id: row.id,
    key: row.key ?? null,
    task_lifecycle_status: row.task_lifecycle_status ?? null,
    created_at: row.created_at ?? null,
    env_key: version?.env_key?.trim() || row.env_key?.trim() || null,
    task_project_target_id: row.task_project_target_id ?? target?.id ?? null,
    project_id: target?.project_id ?? project?.id ?? null,
    project_name: project?.name ?? null,
    project_key: project?.project_key ?? null,
    taskScenarioId: scenario.taskScenarioId,
    scenarioTitle: scenario.scenarioTitle,
    userStory: scenario.userStory,
    hasQaFeedback: hasQaFeedbackFromRawRow(row),
  };
}

function versionNoFromRaw(version: RawEvalVersion | null): number | null {
  return typeof version?.version_no === "number" &&
    Number.isFinite(version.version_no)
    ? version.version_no
    : null;
}

export function flattenFleetEvalVersion(
  version: RawEvalVersion | null,
): Omit<
  FleetUserEvalTaskDetailRow,
  keyof FleetUserEvalTaskRow
> {
  const v =
    version && typeof version === "object" ? version : null;
  return {
    evalVersionId: v?.id?.trim() ? v.id.trim() : null,
    prompt: v?.prompt ?? null,
    versionNo: versionNoFromRaw(v),
    metadata: v?.metadata ?? null,
    factualAnswer: v?.factual_answer ?? null,
    taskModality: null,
    createdBy: null,
    teamId: null,
  };
}

export function flattenFleetUserEvalTaskDetail(
  row: RawEvalTaskRow,
): FleetUserEvalTaskDetailRow {
  const base = flattenFleetUserEvalTask(row);
  const versionFields = flattenFleetEvalVersion(row.eval_task_versions ?? null);
  return {
    ...base,
    ...versionFields,
    taskModality: row.task_modality?.trim() ? row.task_modality.trim() : null,
    createdBy: row.created_by?.trim() ? row.created_by.trim() : null,
    teamId: row.team_id?.trim() ? row.team_id.trim() : null,
  };
}

export function mergeFleetVersionIntoTaskDetail(
  task: FleetUserEvalTaskDetailRow,
  version: FleetEvalTaskVersionPayload,
): FleetUserEvalTaskDetailRow {
  return {
    ...task,
    evalVersionId: version.id,
    prompt: version.prompt,
    versionNo: version.version_no,
    metadata: version.metadata,
    factualAnswer: version.factual_answer,
    env_key: version.env_key ?? task.env_key,
  };
}

function rawVersionToPayload(version: RawEvalVersion): FleetEvalTaskVersionPayload | null {
  const id = version.id?.trim();
  if (!id) return null;
  return {
    id,
    env_key: version.env_key ?? null,
    prompt: version.prompt ?? null,
    version_no: versionNoFromRaw(version),
    metadata: version.metadata ?? null,
    factual_answer: version.factual_answer ?? null,
  };
}

const VERSION_WRITER_NOTES_SELECT =
  "task_id,version_no,resubmission_notes,metadata";

type RawVersionWriterNotesRow = {
  task_id?: string;
  version_no?: number | null;
  resubmission_notes?: string | null;
  metadata?: unknown;
};

export function formatFleetTaskWriterNotes(
  notes: FleetTaskRevisionWriterNote[],
): string | null {
  if (notes.length === 0) return null;
  return notes
    .map((entry) => {
      const label =
        entry.versionNo != null ? `v${entry.versionNo}` : "Revision";
      return `${label}: ${entry.notes}`;
    })
    .join("\n\n");
}

function revisionWriterNoteFromRawVersion(
  row: RawVersionWriterNotesRow,
): FleetTaskRevisionWriterNote | null {
  const notes = revisionWriterNotesFromVersion({
    resubmissionNotes: row.resubmission_notes?.trim()
      ? row.resubmission_notes.trim()
      : null,
    metadata: row.metadata ?? null,
  });
  if (!notes) return null;
  const versionNo =
    typeof row.version_no === "number" && Number.isFinite(row.version_no)
      ? row.version_no
      : null;
  return { versionNo, notes };
}

/** Writer notes left on revision versions (Fleet resubmission_notes / metadata). */
export async function fetchRevisionWriterNotesByTaskIds(
  opts: FleetSupabaseClientOptions,
  taskIds: string[],
): Promise<Map<string, FleetTaskRevisionWriterNote[]>> {
  const unique = [...new Set(taskIds.map((id) => id.trim()).filter(Boolean))];
  const byTaskId = new Map<string, FleetTaskRevisionWriterNote[]>();
  if (unique.length === 0) return byTaskId;

  const chunkSize = 20;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const inList = chunk.map((id) => encodeURIComponent(id)).join(",");
    const url =
      `${opts.config.restBase}/eval_task_versions?` +
      `select=${encodeURIComponent(VERSION_WRITER_NOTES_SELECT)}` +
      `&task_id=in.(${inList})` +
      `&order=version_no.asc`;

    const rows = await supabaseGet<RawVersionWriterNotesRow[]>(url, opts);
    for (const row of rows) {
      const taskId = row.task_id?.trim();
      const note = revisionWriterNoteFromRawVersion(row);
      if (!taskId || !note) continue;
      const key = taskId.toLowerCase();
      const list = byTaskId.get(key) ?? [];
      list.push(note);
      byTaskId.set(key, list);
    }
  }

  for (const [taskId, notes] of byTaskId.entries()) {
    byTaskId.set(
      taskId,
      [...notes].sort((a, b) => (a.versionNo ?? 0) - (b.versionNo ?? 0)),
    );
  }

  return byTaskId;
}

export async function enrichFleetUserEvalTasksWithWriterNotes<
  T extends FleetUserEvalTaskRow,
>(opts: FleetSupabaseClientOptions, tasks: T[]): Promise<T[]> {
  const notesByTaskId = await fetchRevisionWriterNotesByTaskIds(
    opts,
    tasks.map((task) => task.id),
  );
  return tasks.map((task) => {
    const revisionWriterNotes =
      notesByTaskId.get(task.id.trim().toLowerCase()) ?? [];
    const writerNotes = formatFleetTaskWriterNotes(revisionWriterNotes);
    if (!writerNotes) return task;
    return {
      ...task,
      revisionWriterNotes,
      writerNotes,
    };
  });
}

const VERSION_BY_TASK_SELECT =
  "id,task_id,prompt,env_key,version_no,metadata,factual_answer";

const FIRST_DRAFT_VERSION_SELECT = "id,task_id,env_key,version_no,metadata";

/** Highest `version_no` per task_id (revision count in Fleet). */
export async function fetchMaxVersionNoByTaskIds(
  opts: FleetSupabaseClientOptions,
  taskIds: string[],
): Promise<Map<string, number>> {
  const unique = [
    ...new Set(taskIds.map((id) => id.trim()).filter(Boolean)),
  ];
  const maxByTaskId = new Map<string, number>();
  if (unique.length === 0) return maxByTaskId;

  const chunkSize = 40;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const inList = chunk.map((id) => encodeURIComponent(id)).join(",");
    const url =
      `${opts.config.restBase}/eval_task_versions?` +
      `select=${encodeURIComponent("task_id,version_no")}` +
      `&task_id=in.(${inList})` +
      `&order=version_no.desc`;

    const rows = await supabaseGet<RawEvalTaskVersionRow[]>(url, opts);
    for (const row of rows) {
      const taskId = row.task_id?.trim().toLowerCase();
      const versionNo = versionNoFromRaw(row);
      if (!taskId || versionNo == null) continue;
      const prev = maxByTaskId.get(taskId) ?? 0;
      if (versionNo > prev) maxByTaskId.set(taskId, versionNo);
    }
  }

  return maxByTaskId;
}

/** When current_version embed has no prompt, load versions by task_id (newest with text first). */
export async function fetchBestEvalVersionsByTaskIds(
  opts: FleetSupabaseClientOptions,
  taskIds: string[],
): Promise<Map<string, FleetEvalTaskVersionPayload>> {
  const unique = [
    ...new Set(taskIds.map((id) => id.trim()).filter(Boolean)),
  ];
  const best = new Map<string, FleetEvalTaskVersionPayload>();
  if (unique.length === 0) return best;

  const chunkSize = 40;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const inList = chunk.map((id) => encodeURIComponent(id)).join(",");
    const url =
      `${opts.config.restBase}/eval_task_versions?` +
      `select=${encodeURIComponent(VERSION_BY_TASK_SELECT)}` +
      `&task_id=in.(${inList})` +
      `&order=version_no.desc`;

    const rows = await supabaseGet<RawEvalTaskVersionRow[]>(url, opts);
    for (const row of rows) {
      const taskId = row.task_id?.trim();
      if (!taskId || best.has(taskId.toLowerCase())) continue;
      const payload = rawVersionToPayload(row);
      if (!payload?.prompt?.trim()) continue;
      best.set(taskId.toLowerCase(), payload);
    }
  }

  return best;
}

/** v1 rows with creation-time metadata for first-draft AHT. */
export async function fetchFirstDraftVersionsByTaskIds(
  opts: FleetSupabaseClientOptions,
  taskIds: string[],
): Promise<
  Map<string, { envKey: string | null; creationTimeSeconds: number }>
> {
  const unique = [...new Set(taskIds.map((id) => id.trim()).filter(Boolean))];
  const out = new Map<string, { envKey: string | null; creationTimeSeconds: number }>();
  if (unique.length === 0) return out;

  const chunkSize = 40;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const inList = chunk.map((id) => encodeURIComponent(id)).join(",");
    const url =
      `${opts.config.restBase}/eval_task_versions?` +
      `select=${encodeURIComponent(FIRST_DRAFT_VERSION_SELECT)}` +
      `&task_id=in.(${inList})` +
      `&version_no=eq.1`;

    const rows = await supabaseGet<RawEvalTaskVersionRow[]>(url, opts);
    for (const row of rows) {
      const taskId = row.task_id?.trim();
      if (!taskId) continue;
      const key = taskId.toLowerCase();
      if (out.has(key)) continue;

      const creationTimeSeconds = problemCreationTimeSecondsFromMetadata(row.metadata ?? null);
      if (creationTimeSeconds == null) continue;

      out.set(key, {
        envKey: row.env_key?.trim() || null,
        creationTimeSeconds,
      });
    }
  }

  return out;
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

export async function fetchEvalTasksPageForUser(
  opts: FleetSupabaseClientOptions,
  userId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<FleetUserEvalTaskRow[]> {
  const limit = options.limit ?? 1000;
  const offset = options.offset ?? 0;
  // Do not filter by team_id — experts can have tasks across teams (e.g. Long Horizon + BI).
  const url =
    `${opts.config.restBase}/eval_tasks?` +
    `select=${encodeURIComponent(USER_TASK_SELECT)}` +
    `&created_by=eq.${encodeURIComponent(userId)}` +
    `&order=created_at.desc` +
    `&limit=${limit}` +
    `&offset=${offset}`;

  const page = await supabaseGet<RawEvalTaskRow[]>(url, opts);
  return page.map(flattenFleetUserEvalTask);
}

export async function fetchAllEvalTasksForUser(
  opts: FleetSupabaseClientOptions,
  userId: string,
  pageSize = 1000,
): Promise<FleetUserEvalTaskRow[]> {
  const all: FleetUserEvalTaskRow[] = [];
  let offset = 0;
  for (;;) {
    const page = await fetchEvalTasksPageForUser(opts, userId, {
      limit: pageSize,
      offset,
    });
    all.push(...page);
    if (page.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}

async function fetchEvalTasksDetailPageForUser(
  opts: FleetSupabaseClientOptions,
  userId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<FleetUserEvalTaskDetailRow[]> {
  const limit = options.limit ?? 1000;
  const offset = options.offset ?? 0;
  const url =
    `${opts.config.restBase}/eval_tasks?` +
    `select=${encodeURIComponent(USER_TASK_DETAIL_SELECT)}` +
    `&created_by=eq.${encodeURIComponent(userId)}` +
    `&order=created_at.desc` +
    `&limit=${limit}` +
    `&offset=${offset}`;

  const page = await supabaseGet<RawEvalTaskRow[]>(url, opts);
  return page.map(flattenFleetUserEvalTaskDetail);
}

export async function fetchAllEvalTasksForUserWithPrompt(
  opts: FleetSupabaseClientOptions,
  userId: string,
  pageSize = 1000,
): Promise<FleetUserEvalTaskDetailRow[]> {
  const all: FleetUserEvalTaskDetailRow[] = [];
  let offset = 0;
  for (;;) {
    const page = await fetchEvalTasksDetailPageForUser(opts, userId, {
      limit: pageSize,
      offset,
    });
    all.push(...page);
    if (page.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}

/** Load ingest-shaped Fleet tasks by eval task id (scenario user story included). */
export async function fetchEvalTasksByIdsForIngest(
  opts: FleetSupabaseClientOptions,
  taskIds: string[],
): Promise<FleetUserEvalTaskDetailRow[]> {
  const unique = [...new Set(taskIds.map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) return [];

  const out: FleetUserEvalTaskDetailRow[] = [];
  const chunkSize = 40;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const inList = chunk.map((id) => encodeURIComponent(id)).join(",");
    const url =
      `${opts.config.restBase}/eval_tasks?` +
      `select=${encodeURIComponent(USER_TASK_DETAIL_SELECT)}` +
      `&id=in.(${inList})`;

    const page = await supabaseGet<RawEvalTaskRow[]>(url, opts);
    out.push(...page.map(flattenFleetUserEvalTaskDetail));
  }

  return out;
}

/** Full Fleet task rows for offboarding ingest (current version + metadata). */
export async function fetchAllEvalTasksForUserIngest(
  opts: FleetSupabaseClientOptions,
  userId: string,
  pageSize = 1000,
): Promise<FleetUserEvalTaskDetailRow[]> {
  return fetchAllEvalTasksForUserWithPrompt(opts, userId, pageSize);
}
