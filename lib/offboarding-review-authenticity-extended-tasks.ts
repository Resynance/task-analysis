import type { PrismaClient } from "@/generated/prisma/client";
import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import type { FleetUserEvalTaskWithIngest } from "@/lib/offboarding-fleet-task-ingest";
import { loadOffboardingFleetTasksFile } from "@/lib/offboarding-review-fleet-tasks";
import { OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS } from "@/lib/offboarding-review-shared";
import {
  fetchAllEvalTasksForUserWithPrompt,
  fetchBestEvalVersionsByTaskIds,
  mergeFleetVersionIntoTaskDetail,
  type FleetUserEvalTaskDetailRow,
} from "@/lib/fleet-user-eval-tasks";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";
import {
  fleetTaskMatchesRef,
  loadFlaggedAuthenticityInputTasks,
  mergeAuthenticityInputTasksWithFlagged,
  uniqueRelevantTaskIds,
} from "@/lib/offboarding-review-flagged-authenticity-tasks";
import type { UserTaskAuthenticityInputTask } from "@/lib/user-task-authenticity-types";

type LocalPromptRow = {
  id: string;
  body: string;
  sourceId: string | null;
  sourceKey: string | null;
};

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

function createdAtMs(iso: string | null): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function selectQaReviewedFleetTasks(
  tasks: FleetUserEvalTaskWithIngest[],
  maxTasks: number,
): FleetUserEvalTaskWithIngest[] {
  return [...tasks]
    .filter((task) => task.hasQaFeedback === true)
    .sort((a, b) => createdAtMs(b.created_at) - createdAtMs(a.created_at))
    .slice(0, maxTasks);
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

async function loadFleetTaskPromptByTaskId(
  fleetOpts: FleetSupabaseClientOptions,
  userId: string,
): Promise<Map<string, { prompt: string; envKey: string | null }>> {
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

  const promptByTaskId = new Map<string, { prompt: string; envKey: string | null }>();
  for (const task of tasks) {
    const prompt = task.prompt?.trim();
    if (!prompt) continue;
    promptByTaskId.set(task.id.trim().toLowerCase(), {
      prompt,
      envKey: task.env_key?.trim() ? task.env_key.trim() : null,
    });
  }
  return promptByTaskId;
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

function fleetTaskToInputTask(
  fleetTask: FleetUserEvalTaskWithIngest,
  userId: string,
  sourceIndex: number,
  prompt: string,
  envKey: string | null,
): UserTaskAuthenticityInputTask {
  return {
    id: fleetTask.key?.trim() || fleetTask.id,
    sourceIndex,
    title: null,
    text: prompt,
    createdBy: userId,
    project: projectFromFleetTask(fleetTask),
    environment: envKey ?? fleetTask.env_key,
    createdAtIso: fleetTask.created_at,
    lifecycleStatus: fleetTask.task_lifecycle_status?.trim() || null,
  };
}

export async function loadQaReviewedAuthenticityInputTasks(
  prisma: PrismaClient,
  input: {
    userId: string;
    cookie?: string | null;
    maxTasks?: number;
    relevantTaskIds?: string[];
  },
): Promise<{
  tasks: UserTaskAuthenticityInputTask[];
  loadError: string | null;
  skippedNoPrompt: number;
  qaReviewedCount: number;
}> {
  const userId = input.userId.trim();
  const maxTasks = input.maxTasks ?? OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS;
  const cookie = input.cookie?.trim() ?? "";
  const relevantTaskIds = input.relevantTaskIds ?? [];
  const fleetFile = loadOffboardingFleetTasksFile(userId);

  const flaggedOnly = await loadFlaggedAuthenticityInputTasks(prisma, {
    userId,
    relevantTaskIds,
    fleetTasks: fleetFile?.tasks ?? null,
  });

  if (!fleetFile?.tasks.length) {
    if (flaggedOnly.tasks.length > 0) {
      return {
        tasks: flaggedOnly.tasks,
        loadError: null,
        skippedNoPrompt: flaggedOnly.skippedNoPrompt,
        qaReviewedCount: 0,
      };
    }
    return {
      tasks: [],
      loadError:
        "Run Get My Tasks first to load QA-reviewed task metadata from Fleet.",
      skippedNoPrompt: flaggedOnly.skippedNoPrompt,
      qaReviewedCount: 0,
    };
  }

  const qaReviewed = selectQaReviewedFleetTasks(fleetFile.tasks, maxTasks);
  if (qaReviewed.length === 0) {
    if (flaggedOnly.tasks.length > 0) {
      return {
        tasks: flaggedOnly.tasks,
        loadError: null,
        skippedNoPrompt: flaggedOnly.skippedNoPrompt,
        qaReviewedCount: 0,
      };
    }
    return {
      tasks: [],
      loadError:
        "No QA-reviewed tasks found for this user. Re-run Get My Tasks if the Fleet export is stale.",
      skippedNoPrompt: flaggedOnly.skippedNoPrompt,
      qaReviewedCount: 0,
    };
  }

  const prompts = await prisma.prompt.findMany({
    where: {
      extra: { path: "created_by", equals: userId },
    },
    select: {
      id: true,
      body: true,
      sourceId: true,
      sourceKey: true,
    },
  });
  const maps = buildPromptMaps(prompts);

  let fleetPromptByTaskId = new Map<string, { prompt: string; envKey: string | null }>();
  if (cookie) {
    try {
      fleetPromptByTaskId = await loadFleetTaskPromptByTaskId(
        offboardingFleetClientOptions(cookie),
        userId,
      );
    } catch {
      /* Local prompts still work when Fleet fetch fails */
    }
  }

  const tasks: UserTaskAuthenticityInputTask[] = [];
  let skippedNoPrompt = 0;

  qaReviewed.forEach((fleetTask, sourceIndex) => {
    const local = resolveLocalPrompt(fleetTask, maps);
    const fleetPrompt = fleetPromptByTaskId.get(fleetTask.id.trim().toLowerCase());
    const prompt = local?.body?.trim() || fleetPrompt?.prompt?.trim() || "";
    if (!prompt) {
      skippedNoPrompt += 1;
      return;
    }
    tasks.push(
      fleetTaskToInputTask(
        fleetTask,
        userId,
        sourceIndex,
        prompt,
        local ? null : (fleetPrompt?.envKey ?? null),
      ),
    );
  });

  const flaggedFleetTasks: UserTaskAuthenticityInputTask[] = [];
  const seenTaskKeys = new Set(
    [...flaggedOnly.tasks, ...tasks].map((task) => task.id.trim().toLowerCase()),
  );
  for (const ref of uniqueRelevantTaskIds(relevantTaskIds)) {
    const fleetTask = fleetFile.tasks.find((task) => fleetTaskMatchesRef(task, ref));
    if (!fleetTask) continue;
    const taskKey = (fleetTask.key?.trim() || fleetTask.id).toLowerCase();
    if (seenTaskKeys.has(taskKey) || seenTaskKeys.has(fleetTask.id.trim().toLowerCase())) {
      continue;
    }
    const local = resolveLocalPrompt(fleetTask, maps);
    const fleetPrompt = fleetPromptByTaskId.get(fleetTask.id.trim().toLowerCase());
    const prompt = local?.body?.trim() || fleetPrompt?.prompt?.trim() || "";
    if (!prompt) {
      skippedNoPrompt += 1;
      continue;
    }
    const inputTask = fleetTaskToInputTask(
      fleetTask,
      userId,
      flaggedFleetTasks.length,
      prompt,
      local ? null : (fleetPrompt?.envKey ?? null),
    );
    flaggedFleetTasks.push(inputTask);
    seenTaskKeys.add(taskKey);
    seenTaskKeys.add(fleetTask.id.trim().toLowerCase());
  }

  const merged = mergeAuthenticityInputTasksWithFlagged(
    [...flaggedOnly.tasks, ...flaggedFleetTasks],
    tasks,
    maxTasks,
  );

  if (merged.length === 0) {
    return {
      tasks: [],
      loadError:
        skippedNoPrompt > 0 || flaggedOnly.skippedNoPrompt > 0
          ? "QA-reviewed tasks were found, but none had prompt text locally or via Fleet. Ingest missing tasks or paste your Fleet session cookie before running the extended report."
          : "No QA-reviewed tasks with prompt text were available for analysis.",
      skippedNoPrompt: skippedNoPrompt + flaggedOnly.skippedNoPrompt,
      qaReviewedCount: qaReviewed.length,
    };
  }

  return {
    tasks: merged,
    loadError: null,
    skippedNoPrompt: skippedNoPrompt + flaggedOnly.skippedNoPrompt,
    qaReviewedCount: qaReviewed.length,
  };
}
