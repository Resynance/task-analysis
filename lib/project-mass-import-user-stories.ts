import type { Prisma } from "@/generated/prisma/client";
import type { PrismaClient } from "@/generated/prisma/client";
import { discardedWritersProjectAliasKeys } from "@/lib/discarded-task-writers-report";
import { fetchEvalTasksByIdsForIngest } from "@/lib/fleet-user-eval-tasks";
import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";
import {
  getUserStoryFromPromptExtra,
  mergeScenarioFieldsIntoPromptExtra,
} from "@/lib/prompt-extra-user-story";
import { getUserStoryForPrompt } from "@/lib/scenarios/task-user-story";
import type { ProjectFilter } from "@/lib/task-project";

export type BackfillProjectUserStoriesResult = {
  scanned: number;
  updated: number;
  fromScenarios: number;
  fromFleet: number;
  alreadyPresent: number;
  message: string;
};

function projectKeysForMassImport(projectFilter: ProjectFilter): string[] {
  const aliases = discardedWritersProjectAliasKeys(projectFilter);
  if (aliases) return [...aliases];
  return [projectFilter];
}

type PromptRowForUserStory = {
  id: string;
  sourceId: string | null;
  envKey: string | null;
  extra: unknown;
};

function promptRowInDateWindow(
  row: {
    sourceCreated: Date | null;
    createdAt: Date;
  },
  createdSince: Date,
): boolean {
  const created = row.sourceCreated ?? row.createdAt;
  return created.getTime() >= createdSince.getTime();
}

async function loadPromptRowsForUserStoryBackfill(
  prisma: PrismaClient,
  input: {
    projectFilter: ProjectFilter;
    createdSince: Date;
  },
): Promise<PromptRowForUserStory[]> {
  const projectKeys = projectKeysForMassImport(input.projectFilter);
  const rows = await prisma.prompt.findMany({
    where: {
      projectKey: { in: projectKeys },
    },
    select: {
      id: true,
      sourceId: true,
      envKey: true,
      extra: true,
      sourceCreated: true,
      createdAt: true,
    },
  });

  return rows
    .filter((row) => promptRowInDateWindow(row, input.createdSince))
    .map((row) => ({
      id: row.id,
      sourceId: row.sourceId,
      envKey: row.envKey,
      extra: row.extra,
    }));
}

export async function backfillUserStoriesForProjectImport(
  prisma: PrismaClient,
  input: {
    projectFilter: ProjectFilter;
    createdSince: Date;
    fleetOpts?: FleetSupabaseClientOptions | null;
  },
): Promise<BackfillProjectUserStoriesResult> {
  const rows = await loadPromptRowsForUserStoryBackfill(prisma, input);
  if (rows.length === 0) {
    return {
      scanned: 0,
      updated: 0,
      fromScenarios: 0,
      fromFleet: 0,
      alreadyPresent: 0,
      message: "No tasks in scope for user-story backfill.",
    };
  }

  let updated = 0;
  let fromScenarios = 0;
  let fromFleet = 0;
  let alreadyPresent = 0;
  const pendingFleetSourceIds: string[] = [];
  const rowBySourceId = new Map<string, PromptRowForUserStory>();

  for (const row of rows) {
    if (getUserStoryFromPromptExtra(row.extra)) {
      alreadyPresent += 1;
      continue;
    }

    const scenarioStory = getUserStoryForPrompt(row.envKey, row.extra);
    if (scenarioStory) {
      const nextExtra = mergeScenarioFieldsIntoPromptExtra(row.extra, {
        userStory: scenarioStory,
      });
      await prisma.prompt.update({
        where: { id: row.id },
        data: { extra: nextExtra as Prisma.InputJsonValue },
      });
      updated += 1;
      fromScenarios += 1;
      continue;
    }

    const sourceId = row.sourceId?.trim();
    if (sourceId) {
      pendingFleetSourceIds.push(sourceId);
      rowBySourceId.set(sourceId.toLowerCase(), row);
    }
  }

  if (pendingFleetSourceIds.length > 0 && input.fleetOpts) {
    const fleetTasks = await fetchEvalTasksByIdsForIngest(
      input.fleetOpts,
      pendingFleetSourceIds,
    );
    for (const task of fleetTasks) {
      const userStory = task.userStory?.trim();
      if (!userStory) continue;
      const row = rowBySourceId.get(task.id.trim().toLowerCase());
      if (!row) continue;
      if (getUserStoryFromPromptExtra(row.extra)) continue;

      const nextExtra = mergeScenarioFieldsIntoPromptExtra(row.extra, {
        userStory,
        scenarioTitle: task.scenarioTitle,
        taskScenarioId: task.taskScenarioId,
      });
      await prisma.prompt.update({
        where: { id: row.id },
        data: { extra: nextExtra as Prisma.InputJsonValue },
      });
      updated += 1;
      fromFleet += 1;
    }
  }

  let message = `User stories: ${updated} task(s) updated`;
  if (fromScenarios > 0) {
    message += ` (${fromScenarios} from scenarios/*.json`;
    if (fromFleet > 0) message += `, ${fromFleet} from Fleet`;
    message += ")";
  } else if (fromFleet > 0) {
    message += ` (${fromFleet} from Fleet)`;
  }
  if (alreadyPresent > 0) {
    message += `. ${alreadyPresent} already had user stories.`;
  }
  if (updated === 0 && alreadyPresent === 0) {
    message = "No user stories could be resolved for tasks in scope.";
  }

  return {
    scanned: rows.length,
    updated,
    fromScenarios,
    fromFleet,
    alreadyPresent,
    message,
  };
}
