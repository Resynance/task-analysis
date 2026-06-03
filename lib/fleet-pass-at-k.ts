import type { FleetSupabaseConfig } from "@/lib/fleet-supabase-config";

export type FleetSessionRow = {
  eval_task: string;
  status: string | null;
  verifier_executions: { success?: boolean } | null;
};

export type FleetPassAtKRunStats = {
  sessionCount: number;
  passedCount: number;
  failedCount: number;
  pendingCount: number;
};

export type FleetPassAtKResult = {
  fleetTaskId: string;
  taskKey: string | null;
  lifecycleStatus: string | null;
  runStats: FleetPassAtKRunStats;
  /** 1 − pass rate; lower is better */
  passAtKScore: number | null;
  /** Fleet UI pass rate (passed / sessions) */
  fleetPassRate: number | null;
};

const FAILED_STATUSES = new Set([
  "failed",
  "cancelled",
  "timed_out",
  "errored",
]);

export function accumulateSessionStats(
  sessions: FleetSessionRow[],
): Map<string, FleetPassAtKRunStats> {
  const byTask = new Map<string, FleetPassAtKRunStats>();

  for (const row of sessions) {
    const taskId = row.eval_task?.trim();
    if (!taskId) continue;

    let stats = byTask.get(taskId);
    if (!stats) {
      stats = {
        sessionCount: 0,
        passedCount: 0,
        failedCount: 0,
        pendingCount: 0,
      };
      byTask.set(taskId, stats);
    }

    stats.sessionCount += 1;
    const status = (row.status ?? "").trim().toLowerCase();

    if (FAILED_STATUSES.has(status)) {
      stats.failedCount += 1;
      continue;
    }

    if (status === "completed") {
      const ve = row.verifier_executions;
      if (ve?.success === true) {
        stats.passedCount += 1;
      } else if (ve?.success === false) {
        stats.failedCount += 1;
      } else {
        stats.pendingCount += 1;
      }
      continue;
    }

    stats.pendingCount += 1;
  }

  return byTask;
}

/** Fleet datasets UI pass rate (passed / sessions). Higher = easier task. */
export function fleetPassRateFromStats(stats: FleetPassAtKRunStats): number | null {
  if (stats.sessionCount <= 0) return null;
  return stats.passedCount / stats.sessionCount;
}

/** Report score: 1 − pass rate. Lower is better (harder tasks). */
export function passAtKReportScoreFromStats(stats: FleetPassAtKRunStats): number | null {
  const rate = fleetPassRateFromStats(stats);
  return rate == null ? null : 1 - rate;
}

/** @deprecated Use fleetPassRateFromStats */
export const passAtKScoreFromStats = fleetPassRateFromStats;

export function mergePassAtKOntoExtra(
  extra: unknown,
  stats: FleetPassAtKRunStats,
  fleetPassRate: number | null,
  fetchedAtIso: string,
): Record<string, unknown> {
  const reportScore =
    fleetPassRate == null ? null : 1 - fleetPassRate;
  const base =
    extra && typeof extra === "object" && !Array.isArray(extra)
      ? { ...(extra as Record<string, unknown>) }
      : {};
  return {
    ...base,
    pass_at_k_fleet_pass_rate: fleetPassRate,
    pass_at_k_score: reportScore,
    pass_at_k_run_stats: {
      session_count: stats.sessionCount,
      passed_count: stats.passedCount,
      failed_count: stats.failedCount,
      pending_count: stats.pendingCount,
    },
    pass_at_k_fetched_at: fetchedAtIso,
  };
}

export type FleetSupabaseClientOptions = {
  config: FleetSupabaseConfig;
  accessToken: string;
};

function authHeaders(opts: FleetSupabaseClientOptions): HeadersInit {
  return {
    accept: "application/json",
    apikey: opts.config.anonKey,
    authorization: `Bearer ${opts.accessToken}`,
    "content-type": "application/json",
  };
}

async function supabaseGet<T>(url: string, opts: FleetSupabaseClientOptions): Promise<T> {
  const res = await fetch(url, { headers: authHeaders(opts) });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Supabase GET ${res.status}: ${body.slice(0, 400)}`);
  }
  return (await res.json()) as T;
}

const SESSION_SELECT =
  "eval_task,status,job_id,verifier_executions!sessions_verifier_execution_fkey(success)";

const EVAL_TASK_SELECT =
  "key,team_id,created_at,id,task_modality,task_lifecycle_status";

export async function fetchSessionsForTaskIds(
  opts: FleetSupabaseClientOptions,
  taskIds: string[],
): Promise<FleetSessionRow[]> {
  if (taskIds.length === 0) return [];

  const inList = taskIds.map((id) => encodeURIComponent(id)).join(",");
  const url =
    `${opts.config.restBase}/sessions?` +
    `select=${encodeURIComponent(SESSION_SELECT)}` +
    `&eval_task=in.(${inList})`;

  return supabaseGet<FleetSessionRow[]>(url, opts);
}

export type FleetEvalTaskRow = {
  id: string;
  key: string;
  task_lifecycle_status: string | null;
  created_at?: string;
};

/** Paginated eval_tasks for a Fleet project (matches datasets UI). */
export async function fetchEvalTasksForProject(
  opts: FleetSupabaseClientOptions,
  projectId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<FleetEvalTaskRow[]> {
  const limit = options.limit ?? 25;
  const offset = options.offset ?? 0;
  const teamFilter = opts.config.teamId
    ? `&team_id=eq.${encodeURIComponent(opts.config.teamId)}`
    : "";

  const url =
    `${opts.config.restBase}/eval_tasks?` +
    `select=${encodeURIComponent(
      `${EVAL_TASK_SELECT},eval_task_projects!inner(project_id,project:task_projects!inner(status))`,
    )}` +
    `&eval_task_projects.project_id=eq.${encodeURIComponent(projectId)}` +
    teamFilter +
    `&order=created_at.desc` +
    `&limit=${limit}` +
    `&offset=${offset}`;

  return supabaseGet<FleetEvalTaskRow[]>(url, opts);
}

export async function fetchAllEvalTasksForProject(
  opts: FleetSupabaseClientOptions,
  projectId: string,
  pageSize = 100,
): Promise<FleetEvalTaskRow[]> {
  const all: FleetEvalTaskRow[] = [];
  let offset = 0;
  for (;;) {
    const page = await fetchEvalTasksForProject(opts, projectId, {
      limit: pageSize,
      offset,
    });
    all.push(...page);
    if (page.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}

export async function computePassAtKForTaskIds(
  opts: FleetSupabaseClientOptions,
  tasks: FleetEvalTaskRow[],
  batchSize = 40,
): Promise<FleetPassAtKResult[]> {
  const taskById = new Map(tasks.map((t) => [t.id, t] as const));
  const statsById = new Map<string, FleetPassAtKRunStats>();

  const ids = [...taskById.keys()];
  for (let i = 0; i < ids.length; i += batchSize) {
    const batch = ids.slice(i, i + batchSize);
    const sessions = await fetchSessionsForTaskIds(opts, batch);
    const batchStats = accumulateSessionStats(sessions);
    for (const [id, stats] of batchStats) {
      statsById.set(id, stats);
    }
  }

  return ids.map((id) => {
    const task = taskById.get(id)!;
    const runStats = statsById.get(id) ?? {
      sessionCount: 0,
      passedCount: 0,
      failedCount: 0,
      pendingCount: 0,
    };
    return {
      fleetTaskId: id,
      taskKey: task.key ?? null,
      lifecycleStatus: task.task_lifecycle_status ?? null,
      runStats,
      passAtKScore: passAtKReportScoreFromStats(runStats),
      fleetPassRate: fleetPassRateFromStats(runStats),
    };
  });
}
