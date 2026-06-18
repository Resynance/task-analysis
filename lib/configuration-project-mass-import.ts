import type { PrismaClient } from "@/generated/prisma/client";
import {
  createdSinceFromWindowDays,
  type ProjectMassImportWindowDays,
} from "@/lib/configuration-project-mass-import-options";
import { ingestFeedbackFromFeedbackDirectory } from "@/lib/dataset/import-feedback-csv";
import { ingestPromptsFromPromptsDirectoriesForProject } from "@/lib/dataset/import-prompts-json";
import {
  listPromptsDirectoryImportFiles,
  projectKeyFromPromptImportPath,
} from "@/lib/dataset/prompts-json";
import { discardedWritersProjectAliasKeys } from "@/lib/discarded-task-writers-report";
import {
  getCreatedByEmailFromExtra,
  getCreatedByIdFromExtra,
  getCreatedByNameFromExtra,
} from "@/lib/explore/creator-from-extra";
import { filterRowsByProject } from "@/lib/filter-prompts-by-project";
import { listFeedbackCsvFiles, projectAndEnvFromFeedbackCsvPath } from "@/lib/dataset/feedback-csv";
import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import { ingestMissingOffboardingFeedbackForUsers } from "@/lib/offboarding-ingest-missing-feedback";
import { ingestMissingOffboardingTasksForUsers } from "@/lib/offboarding-ingest-missing-tasks";
import { backfillUserStoriesForProjectImport } from "@/lib/project-mass-import-user-stories";
import { fetchPromptLibraryMeta } from "@/lib/prompt-library-page";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";
import {
  getProjectFilterShortLabel,
  parseProjectFilter,
  UNASSIGNED_PROJECT_QUERY,
  type ProjectFilter,
} from "@/lib/task-project";

export {
  createdSinceFromWindowDays,
  PROJECT_MASS_IMPORT_WINDOW_DAYS,
  parseProjectMassImportWindowDays,
  type ProjectMassImportWindowDays,
} from "@/lib/configuration-project-mass-import-options";

const FLEET_USER_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ProjectMassImportAuthor = {
  userId: string;
  displayName: string | null;
  email: string | null;
};

export type ProjectMassImportDiskResult = {
  prompts: Awaited<
    ReturnType<typeof ingestPromptsFromPromptsDirectoriesForProject>
  > | null;
  feedback: Awaited<ReturnType<typeof ingestFeedbackFromFeedbackDirectory>> | null;
  errors: string[];
};

export type ProjectMassImportFleetResult = {
  authors: ProjectMassImportAuthor[];
  tasks: Awaited<ReturnType<typeof ingestMissingOffboardingTasksForUsers>> | null;
  feedback: Awaited<ReturnType<typeof ingestMissingOffboardingFeedbackForUsers>> | null;
  errors: string[];
};

export type ProjectMassImportUserStoriesResult = Awaited<
  ReturnType<typeof backfillUserStoriesForProjectImport>
>;

export type ProjectMassImportResult = {
  projectFilter: ProjectFilter;
  projectLabel: string;
  windowDays: ProjectMassImportWindowDays;
  createdSinceIso: string;
  disk: ProjectMassImportDiskResult;
  fleet: ProjectMassImportFleetResult | null;
  userStories: ProjectMassImportUserStoriesResult;
  message: string;
};

function fleetOptsFromCookie(cookie: string): FleetSupabaseClientOptions {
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

export function parseProjectMassImportSelection(
  raw: string | null | undefined,
): ProjectFilter | null {
  const value = raw?.trim();
  if (!value) return null;
  const filter = parseProjectFilter({ project: value });
  if (filter === "all" || filter === UNASSIGNED_PROJECT_QUERY) return null;
  return filter;
}

export function projectKeyFiltersForMassImport(
  projectFilter: ProjectFilter,
): string[] {
  const aliases = discardedWritersProjectAliasKeys(projectFilter);
  if (aliases) return [...aliases];
  return [projectFilter];
}

function promptMetaCreatedAt(row: { sourceCreated: Date | null; createdAt: Date }): Date {
  return row.sourceCreated ?? row.createdAt;
}

export function listDiskProjectKeysForMassImport(): string[] {
  const slugs = new Set<string>();
  for (const filePath of listPromptsDirectoryImportFiles()) {
    slugs.add(projectKeyFromPromptImportPath(filePath));
  }
  for (const filePath of listFeedbackCsvFiles()) {
    slugs.add(projectAndEnvFromFeedbackCsvPath(filePath).projectKey);
  }
  return [...slugs]
    .filter((slug) => slug.trim().length > 0)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export async function listProjectMassImportOptions(
  prisma: PrismaClient,
): Promise<string[]> {
  const slugs = new Set(listDiskProjectKeysForMassImport());
  const meta = await fetchPromptLibraryMeta(prisma);
  for (const row of meta) {
    const key = row.projectKey?.trim().toLowerCase();
    if (key) slugs.add(key);
  }
  return [...slugs].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export async function listFleetAuthorsForProject(
  prisma: PrismaClient,
  projectFilter: ProjectFilter,
  options?: { createdSince?: Date },
): Promise<ProjectMassImportAuthor[]> {
  const createdSinceMs = options?.createdSince?.getTime() ?? null;
  const promptMeta = await fetchPromptLibraryMeta(prisma);
  const scoped = filterRowsByProject(promptMeta, projectFilter).filter((row) => {
    if (createdSinceMs == null) return true;
    return promptMetaCreatedAt(row).getTime() >= createdSinceMs;
  });
  const byUserId = new Map<string, ProjectMassImportAuthor>();

  for (const row of scoped) {
    const userId = getCreatedByIdFromExtra(row.extra)?.trim().toLowerCase();
    if (!userId || !FLEET_USER_ID_RE.test(userId)) continue;
    if (byUserId.has(userId)) continue;
    byUserId.set(userId, {
      userId,
      displayName: getCreatedByNameFromExtra(row.extra),
      email: getCreatedByEmailFromExtra(row.extra),
    });
  }

  return [...byUserId.values()].sort((a, b) =>
    (a.displayName ?? a.userId).localeCompare(b.displayName ?? b.userId, undefined, {
      sensitivity: "base",
    }),
  );
}

export async function runProjectMassImportFromDisk(
  prisma: PrismaClient,
  projectFilter: ProjectFilter,
  options?: { createdSince?: Date },
): Promise<ProjectMassImportDiskResult> {
  const errors: string[] = [];
  let prompts: ProjectMassImportDiskResult["prompts"] = null;
  let feedback: ProjectMassImportDiskResult["feedback"] = null;

  try {
    prompts = await ingestPromptsFromPromptsDirectoriesForProject(
      prisma,
      projectFilter,
      options,
    );
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Prompt ingest failed.");
  }

  try {
    feedback = await ingestFeedbackFromFeedbackDirectory(prisma, {
      projectFilter,
      createdSince: options?.createdSince,
    });
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Feedback ingest failed.");
  }

  return { prompts, feedback, errors };
}

export async function runProjectMassImportFromFleet(
  prisma: PrismaClient,
  input: {
    cookie: string;
    projectFilter: ProjectFilter;
    includeNonProduction?: boolean;
    createdSince?: Date;
    authors?: ProjectMassImportAuthor[];
  },
): Promise<ProjectMassImportFleetResult> {
  const errors: string[] = [];
  const projectKeyFilters = projectKeyFiltersForMassImport(input.projectFilter);
  const authors =
    input.authors ??
    (await listFleetAuthorsForProject(prisma, input.projectFilter, {
      createdSince: input.createdSince,
    }));

  if (authors.length === 0) {
    return {
      authors,
      tasks: null,
      feedback: null,
      errors: [
        "No Fleet user ids found for authors with tasks in this project and date window. Import recent tasks from disk first or sync writers from Fleet.",
      ],
    };
  }

  let tasks: ProjectMassImportFleetResult["tasks"] = null;
  let feedback: ProjectMassImportFleetResult["feedback"] = null;

  try {
    tasks = await ingestMissingOffboardingTasksForUsers(prisma, {
      cookie: input.cookie,
      includeNonProduction: input.includeNonProduction ?? true,
      projectKeyFilters,
      createdSince: input.createdSince,
      users: authors,
    });
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Fleet task ingest failed.");
  }

  try {
    feedback = await ingestMissingOffboardingFeedbackForUsers(prisma, {
      cookie: input.cookie,
      projectKeyFilters,
      createdSince: input.createdSince,
      users: authors,
    });
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Fleet feedback ingest failed.");
  }

  return { authors, tasks, feedback, errors };
}

export async function runProjectMassImport(
  prisma: PrismaClient,
  input: {
    projectFilter: ProjectFilter;
    cookie?: string | null;
    includeDisk?: boolean;
    includeFleet?: boolean;
    includeNonProduction?: boolean;
    windowDays?: ProjectMassImportWindowDays;
  },
): Promise<ProjectMassImportResult> {
  const includeDisk = input.includeDisk !== false;
  const includeFleet = input.includeFleet === true;
  const windowDays = input.windowDays ?? 14;
  const createdSince = createdSinceFromWindowDays(windowDays);
  const projectLabel = getProjectFilterShortLabel(input.projectFilter);

  const disk = includeDisk
    ? await runProjectMassImportFromDisk(prisma, input.projectFilter, { createdSince })
    : { prompts: null, feedback: null, errors: [] as string[] };

  let fleet: ProjectMassImportFleetResult | null = null;
  if (includeFleet) {
    const cookie = input.cookie?.trim();
    if (!cookie) {
      fleet = {
        authors: [],
        tasks: null,
        feedback: null,
        errors: ["Fleet import requires an active Fleet session (npm run fleet:login)."],
      };
    } else {
      fleet = await runProjectMassImportFromFleet(prisma, {
        cookie,
        projectFilter: input.projectFilter,
        includeNonProduction: input.includeNonProduction,
        createdSince,
      });
    }
  }

  const userStories = await backfillUserStoriesForProjectImport(prisma, {
    projectFilter: input.projectFilter,
    createdSince,
    fleetOpts: input.cookie?.trim() ? fleetOptsFromCookie(input.cookie.trim()) : null,
  });

  const parts: string[] = [
    `Project: ${projectLabel} (all environments).`,
    `Window: last ${windowDays} days (since ${createdSince.toISOString()}).`,
  ];

  if (disk.prompts) parts.push(disk.prompts.message);
  if (disk.feedback) parts.push(disk.feedback.message);
  if (fleet?.tasks) parts.push(fleet.tasks.message);
  if (fleet?.feedback) parts.push(fleet.feedback.message);
  parts.push(userStories.message);

  const warnings = [...disk.errors, ...(fleet?.errors ?? [])];
  if (warnings.length > 0) {
    parts.push(`Warnings: ${warnings.join(" | ")}`);
  }

  if (
    !disk.prompts &&
    !disk.feedback &&
    !fleet?.tasks &&
    !fleet?.feedback &&
    warnings.length === 0
  ) {
    parts.push("No import sources were selected.");
  }

  return {
    projectFilter: input.projectFilter,
    projectLabel,
    windowDays,
    createdSinceIso: createdSince.toISOString(),
    disk,
    fleet,
    userStories,
    message: parts.join(" "),
  };
}
