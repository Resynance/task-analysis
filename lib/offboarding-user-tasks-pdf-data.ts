import type { PrismaClient } from "@/generated/prisma/client";
import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import { loadOffboardingFleetTasksFile } from "@/lib/offboarding-review-fleet-tasks";
import type { FleetUserEvalTaskWithIngest } from "@/lib/offboarding-fleet-task-ingest";
import type {
  OffboardingUserTasksPdfInput,
  OffboardingUserTasksPdfRow,
} from "@/lib/offboarding-user-tasks-pdf";
import {
  fetchAllEvalTasksForUserWithPrompt,
  fetchBestEvalVersionsByTaskIds,
  mergeFleetVersionIntoTaskDetail,
  enrichFleetUserEvalTasksWithWriterNotes,
  type FleetUserEvalTaskDetailRow,
  type FleetUserEvalTaskRow,
} from "@/lib/fleet-user-eval-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import {
  getTaskLifecycleStatusFromExtra,
} from "@/lib/task-lifecycle";
import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";

type LocalPromptRow = {
  id: string;
  body: string;
  sourceId: string | null;
  sourceKey: string | null;
  projectKey: string;
  envKey: string | null;
  sourceCreated: Date | null;
  createdAt: Date;
  extra: unknown;
};

function projectFromExtra(extra: unknown): { name: string | null; key: string | null } {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) {
    return { name: null, key: null };
  }
  const record = extra as Record<string, unknown>;
  const name =
    typeof record.project_name === "string" && record.project_name.trim()
      ? record.project_name.trim()
      : null;
  const key =
    typeof record.project_key === "string" && record.project_key.trim()
      ? record.project_key.trim()
      : typeof record.import_project_key === "string" && record.import_project_key.trim()
        ? record.import_project_key.trim()
        : null;
  return { name, key };
}

function formatProjectLabel(input: {
  name: string | null;
  key: string | null;
}): string | null {
  const name = input.name?.trim() || null;
  const key = input.key?.trim() || null;
  if (name && key && name.toLowerCase() !== key.toLowerCase()) {
    return `${name} (${key})`;
  }
  return name ?? key;
}

function projectFromFleetTask(fleetTask: FleetUserEvalTaskWithIngest): string | null {
  return formatProjectLabel({
    name: fleetTask.project_name,
    key: fleetTask.project_key,
  });
}

function projectFromLocalPrompt(local: LocalPromptRow): string | null {
  const fromExtra = projectFromExtra(local.extra);
  return (
    formatProjectLabel(fromExtra) ??
    (local.projectKey.trim() ? local.projectKey.trim() : null)
  );
}

function lifecycleFromExtra(extra: unknown): string | null {
  return getTaskLifecycleStatusFromExtra(extra);
}

function createdAtIso(
  sourceCreated: Date | null,
  createdAt: Date,
  fleetIso: string | null,
): string | null {
  if (sourceCreated) return sourceCreated.toISOString();
  if (fleetIso) return fleetIso;
  return createdAt.toISOString();
}

function buildPromptMaps(prompts: LocalPromptRow[]) {
  const bySourceId = new Map<string, LocalPromptRow>();
  const bySourceKey = new Map<string, LocalPromptRow>();
  for (const prompt of prompts) {
    if (prompt.sourceId?.trim()) {
      bySourceId.set(prompt.sourceId.trim().toLowerCase(), prompt);
    }
    if (prompt.sourceKey?.trim()) {
      bySourceKey.set(prompt.sourceKey.trim().toLowerCase(), prompt);
    }
  }
  return { bySourceId, bySourceKey };
}

function resolveLocalPrompt(
  fleetTask: FleetUserEvalTaskWithIngest,
  maps: ReturnType<typeof buildPromptMaps>,
): LocalPromptRow | null {
  const byId = maps.bySourceId.get(fleetTask.id.trim().toLowerCase());
  if (byId) return byId;
  const key = fleetTask.key?.trim().toLowerCase();
  if (key) return maps.bySourceKey.get(key) ?? null;
  return null;
}

function writerNotesFromLocalExtra(extra: unknown): string | null {
  if (!extra || typeof extra !== "object") return null;
  const notes = (extra as Record<string, unknown>).revision_writer_notes;
  return typeof notes === "string" && notes.trim() ? notes.trim() : null;
}

function writerNotesForTask(
  fleetTask: Pick<FleetUserEvalTaskRow, "writerNotes">,
  localExtra: unknown,
): string | null {
  return (
    fleetTask.writerNotes?.trim() ||
    writerNotesFromLocalExtra(localExtra) ||
    null
  );
}

function qaReviewedFromFleetTask(
  fleetTask: Pick<FleetUserEvalTaskWithIngest, "hasQaFeedback">,
): boolean | null {
  return typeof fleetTask.hasQaFeedback === "boolean" ? fleetTask.hasQaFeedback : null;
}

function rowFromFleetAndLocal(
  fleetTask: FleetUserEvalTaskWithIngest,
  local: LocalPromptRow | null,
  fleetPromptByTaskId: Map<string, { prompt: string; envKey: string | null }>,
): OffboardingUserTasksPdfRow {
  const fleetPrompt = fleetPromptByTaskId.get(fleetTask.id.trim().toLowerCase());
  const prompt =
    local?.body?.trim() ||
    fleetPrompt?.prompt ||
    "—";
  return {
    taskId: fleetTask.id,
    taskKey: fleetTask.key ?? local?.sourceKey ?? null,
    project:
      (local ? projectFromLocalPrompt(local) : null) ?? projectFromFleetTask(fleetTask),
    prompt,
    environment: local?.envKey ?? fleetPrompt?.envKey ?? fleetTask.env_key,
    lifecycleStage:
      lifecycleFromExtra(local?.extra) ?? fleetTask.task_lifecycle_status,
    hasQaFeedback: qaReviewedFromFleetTask(fleetTask),
    createdAtIso: createdAtIso(
      local?.sourceCreated ?? null,
      local?.createdAt ?? new Date(0),
      fleetTask.created_at,
    ),
    writerNotes: writerNotesForTask(fleetTask, local?.extra),
  };
}

function rowFromLocalOnly(local: LocalPromptRow): OffboardingUserTasksPdfRow {
  return {
    taskId: local.sourceId,
    taskKey: local.sourceKey,
    project: projectFromLocalPrompt(local),
    prompt: local.body,
    environment: local.envKey,
    lifecycleStage: lifecycleFromExtra(local.extra),
    hasQaFeedback: null,
    createdAtIso: createdAtIso(local.sourceCreated, local.createdAt, null),
    writerNotes: writerNotesFromLocalExtra(local.extra),
  };
}

function sortRows(rows: OffboardingUserTasksPdfRow[]): OffboardingUserTasksPdfRow[] {
  return [...rows].sort((a, b) => {
    const aT = a.createdAtIso ? Date.parse(a.createdAtIso) : 0;
    const bT = b.createdAtIso ? Date.parse(b.createdAtIso) : 0;
    return bT - aT;
  });
}

async function loadFleetTaskDetailsForUser(
  fleetOpts: FleetSupabaseClientOptions,
  userId: string,
): Promise<{
  promptByTaskId: Map<string, { prompt: string; envKey: string | null }>;
  tasks: FleetUserEvalTaskDetailRow[];
}> {
  let tasks = await fetchAllEvalTasksForUserWithPrompt(fleetOpts, userId);
  const needsPrompt = tasks.filter((task) => !task.prompt?.trim());
  if (needsPrompt.length > 0) {
    const versions = await fetchBestEvalVersionsByTaskIds(
      fleetOpts,
      needsPrompt.map((task) => task.id),
    );
    tasks = tasks.map((task) => {
      if (task.prompt?.trim()) return task;
      const version = versions.get(task.id.trim().toLowerCase());
      if (!version) return task;
      return mergeFleetVersionIntoTaskDetail(task, version);
    });
  }
  tasks = await enrichFleetUserEvalTasksWithWriterNotes(fleetOpts, tasks);

  const promptByTaskId = new Map<string, { prompt: string; envKey: string | null }>();
  for (const task of tasks) {
    const prompt = task.prompt?.trim();
    if (!prompt) continue;
    promptByTaskId.set(task.id.trim().toLowerCase(), {
      prompt,
      envKey: task.env_key?.trim() ? task.env_key.trim() : null,
    });
  }
  return { promptByTaskId, tasks };
}

function offboardingFleetClientOptions(cookie: string): FleetSupabaseClientOptions {
  const apiConfig = loadOffboardingFleetApiConfig();
  return {
    config: toFleetSupabaseConfig(apiConfig),
    accessToken: resolveFleetAccessToken({
      cookie,
      supabaseRef: apiConfig.supabaseRef,
      cookieOnly: true,
    }),
  };
}

export async function loadOffboardingUserTasksPdfInput(
  prisma: PrismaClient,
  input: {
    userId: string;
    displayName?: string | null;
    email?: string | null;
    /** Fleet session cookie — loads prompt text for tasks not in the local library. */
    cookie?: string | null;
  },
): Promise<OffboardingUserTasksPdfInput> {
  const userId = input.userId.trim();
  const displayName = input.displayName?.trim() || userId;
  const email = input.email?.trim().toLowerCase() ?? null;
  const cookie = input.cookie?.trim() ?? "";

  const prompts = await prisma.prompt.findMany({
    where: {
      extra: { path: "created_by", equals: userId },
    },
    select: {
      id: true,
      body: true,
      sourceId: true,
      sourceKey: true,
      projectKey: true,
      envKey: true,
      sourceCreated: true,
      createdAt: true,
      extra: true,
    },
    orderBy: [{ sourceCreated: "desc" }, { createdAt: "desc" }],
  });

  const maps = buildPromptMaps(prompts);
  const fleetFile = loadOffboardingFleetTasksFile(userId);
  let fleetPromptByTaskId = new Map<
    string,
    { prompt: string; envKey: string | null }
  >();
  let liveFleetTasks: FleetUserEvalTaskDetailRow[] = [];
  if (cookie) {
    try {
      const fleetLoaded = await loadFleetTaskDetailsForUser(
        offboardingFleetClientOptions(cookie),
        userId,
      );
      fleetPromptByTaskId = fleetLoaded.promptByTaskId;
      liveFleetTasks = fleetLoaded.tasks;
    } catch {
      /* PDF still works from local library when Fleet fetch fails */
    }
  }

  let rows: OffboardingUserTasksPdfRow[] = [];

  if (fleetFile?.tasks.length) {
    const usedLocalIds = new Set<string>();
    for (const fleetTask of fleetFile.tasks) {
      const local = resolveLocalPrompt(fleetTask, maps);
      if (local) usedLocalIds.add(local.id);
      rows.push(rowFromFleetAndLocal(fleetTask, local, fleetPromptByTaskId));
    }
    for (const local of prompts) {
      if (!usedLocalIds.has(local.id)) {
        rows.push(rowFromLocalOnly(local));
      }
    }
  } else if (liveFleetTasks.length > 0) {
    const usedLocalIds = new Set<string>();
    for (const fleetTask of liveFleetTasks) {
      const withIngest: FleetUserEvalTaskWithIngest = {
        ...fleetTask,
        ingestStatus: "missing",
        localPromptId: null,
      };
      const local = resolveLocalPrompt(withIngest, maps);
      if (local) usedLocalIds.add(local.id);
      rows.push(rowFromFleetAndLocal(withIngest, local, fleetPromptByTaskId));
    }
    for (const local of prompts) {
      if (!usedLocalIds.has(local.id)) {
        rows.push(rowFromLocalOnly(local));
      }
    }
  } else {
    rows = prompts.map(rowFromLocalOnly);
  }

  rows = sortRows(rows);

  return {
    generatedAtIso: new Date().toISOString(),
    user: { userId, displayName, email },
    tasks: rows,
  };
}
