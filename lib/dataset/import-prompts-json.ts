import type { Prisma } from "@/generated/prisma/client";
import type { PrismaClient } from "@/generated/prisma/client";
import { DATASET_IMPORTED_TASKS_GUIDELINE_NAME } from "@/lib/dataset/guideline-names";
import path from "node:path";
import { parsePromptsCsvFile } from "@/lib/dataset/prompts-csv";
import {
  buildExtra,
  listPromptsDirectoryImportFiles,
  parsePromptsJsonFile,
  projectKeyFromPromptImportPath,
  resolvePromptsJsonPath,
  type TaskRow,
} from "@/lib/dataset/prompts-json";
import { envMatchesFilter, type EnvFilter } from "@/lib/task-environment";
import {
  projectMatchesFilter,
  type ProjectFilter,
} from "@/lib/task-project";
import { syncUsersFromPromptImportRows } from "@/lib/users-json-sync";

const DATASET_GUIDELINE_NAME = DATASET_IMPORTED_TASKS_GUIDELINE_NAME;

async function getOrCreateDatasetGuideline(
  prisma: PrismaClient,
): Promise<string> {
  const existing = await prisma.guideline.findFirst({
    where: { name: DATASET_GUIDELINE_NAME },
  });
  if (existing) {
    return existing.id;
  }

  const created = await prisma.guideline.create({
    data: {
      name: DATASET_GUIDELINE_NAME,
      content: `These prompts were imported from JSON or CSV files under \`Prompts/\` or \`prompts/\`. Evaluate whether each task is clear, scoped, safe for training, and appropriate for the target environment (see env_key / modality in metadata).`,
    },
  });
  return created.id;
}

export type ImportedPromptTaskRow = { row: TaskRow; projectKey: string };

async function upsertTaskRows(
  prisma: PrismaClient,
  rows: ImportedPromptTaskRow[],
  guidelineId: string,
): Promise<{ synced: number; skipped: number }> {
  let synced = 0;
  let skipped = 0;

  for (const { row, projectKey } of rows) {
    const v = row.eval_task_versions;
    const body = v?.prompt?.trim();
    if (!body) {
      skipped += 1;
      continue;
    }

    const sourceCreated = Number.isNaN(Date.parse(row.created_at))
      ? null
      : new Date(row.created_at);

    const payload = {
      body,
      guidelineId,
      sourceId: row.id,
      sourceKey: row.key,
      projectKey,
      envKey: v?.env_key ?? null,
      versionNo: v?.version_no ?? null,
      taskModality: row.task_modality ?? null,
      sourceCreated,
      extra: buildExtra(row, projectKey) as Prisma.InputJsonValue,
    };

    await prisma.prompt.upsert({
      where: { sourceId: row.id },
      create: payload,
      update: {
        body: payload.body,
        guidelineId: payload.guidelineId,
        sourceKey: payload.sourceKey,
        projectKey: payload.projectKey,
        envKey: payload.envKey,
        versionNo: payload.versionNo,
        taskModality: payload.taskModality,
        sourceCreated: payload.sourceCreated,
        extra: payload.extra,
      },
    });
    synced += 1;
  }

  return { synced, skipped };
}

export async function upsertImportedPromptTaskRows(
  prisma: PrismaClient,
  rows: ImportedPromptTaskRow[],
): Promise<{ synced: number; skipped: number; guidelineId: string }> {
  const guidelineId = await getOrCreateDatasetGuideline(prisma);
  const { synced, skipped } = await upsertTaskRows(prisma, rows, guidelineId);
  return { synced, skipped, guidelineId };
}

export type SkippedPromptImportFile = {
  filePath: string;
  reason: string;
};

export type ImportPromptsResult = {
  /** Legacy single-file path when using one-file import only */
  filePath: string | null;
  filePaths: string[];
  synced: number;
  skipped: number;
  /** Duplicate task ids dropped when merging multiple JSON/CSV files (first wins). */
  duplicatesDropped: number;
  /** JSON/CSV files that were not task exports (e.g. pass@k metrics) — ingest continues. */
  skippedFiles: SkippedPromptImportFile[];
  usersAdded: number;
  usersUpdated: number;
  message: string;
};

function parsePromptImportFile(filePath: string): TaskRow[] {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".csv") return parsePromptsCsvFile(filePath);
  if (ext === ".json") return parsePromptsJsonFile(filePath);
  throw new Error(`Unsupported prompt import format: ${filePath}`);
}

function mergeRowsDedupeById(
  filePaths: string[],
): {
  rows: TaskRowWithProject[];
  duplicatesDropped: number;
  skippedFiles: SkippedPromptImportFile[];
} {
  const byId = new Map<string, TaskRowWithProject>();
  let duplicatesDropped = 0;
  const skippedFiles: SkippedPromptImportFile[] = [];

  for (const filePath of filePaths) {
    const projectKey = projectKeyFromPromptImportPath(filePath);
    let parsed: TaskRow[];
    try {
      parsed = parsePromptImportFile(filePath);
    } catch (e) {
      skippedFiles.push({
        filePath,
        reason: e instanceof Error ? e.message : String(e),
      });
      continue;
    }
    for (const row of parsed) {
      const existing = byId.get(row.id);
      if (!existing) {
        byId.set(row.id, { row, projectKey });
        continue;
      }
      const existingEnv = existing.row.eval_task_versions?.env_key?.trim();
      const newEnv = row.eval_task_versions?.env_key?.trim();
      if (!existingEnv && newEnv) {
        byId.set(row.id, { row, projectKey });
      } else {
        duplicatesDropped += 1;
      }
    }
  }

  const rows = [...byId.values()];
  if (rows.length === 0 && filePaths.length > 0 && skippedFiles.length === filePaths.length) {
    const summary = skippedFiles
      .map((s) => `${path.basename(s.filePath)}: ${s.reason}`)
      .join("; ");
    throw new Error(`No prompt task rows could be imported. ${summary}`);
  }
  return { rows, duplicatesDropped, skippedFiles };
}

/**
 * Reads every `.json` and `.csv` file in `Prompts/` and `prompts/` (plus one nested project
 * folder), merges rows, dedupes by task `id` (first occurrence wins), then upserts into
 * `Prompt` by `sourceId`.
 */
function taskRowMatchesEnv(row: TaskRow, envFilter: EnvFilter): boolean {
  return envMatchesFilter(row.eval_task_versions?.env_key, envFilter);
}

function taskRowMatchesCreatedSince(row: TaskRow, createdSince: Date): boolean {
  const created = row.created_at?.trim();
  if (!created) return false;
  const ms = Date.parse(created);
  return Number.isFinite(ms) && ms >= createdSince.getTime();
}

async function ingestMergedPromptRows(
  prisma: PrismaClient,
  input: {
    filePaths: string[];
    rows: TaskRowWithProject[];
    duplicatesDropped: number;
    skippedFiles: SkippedPromptImportFile[];
    envFilter?: EnvFilter;
    projectFilter?: ProjectFilter;
    createdSince?: Date;
  },
): Promise<ImportPromptsResult> {
  const envFilter = input.envFilter;
  const projectFilter = input.projectFilter;
  const createdSince = input.createdSince;
  let rows = input.rows;
  if (envFilter && envFilter !== "all") {
    rows = rows.filter(({ row }) => taskRowMatchesEnv(row, envFilter));
  }
  if (projectFilter && projectFilter !== "all") {
    rows = rows.filter(({ projectKey }) =>
      projectMatchesFilter({ projectKey }, projectFilter),
    );
  }
  if (createdSince) {
    rows = rows.filter(({ row }) => taskRowMatchesCreatedSince(row, createdSince));
  }

  const guidelineId = await getOrCreateDatasetGuideline(prisma);
  const { synced, skipped } = await upsertTaskRows(prisma, rows, guidelineId);
  const userSync = syncUsersFromPromptImportRows(rows);

  const fileList =
    input.filePaths.length <= 3
      ? input.filePaths.map((p) => p.split(/[/\\]/).slice(-2).join("/")).join(", ")
      : `${input.filePaths.length} files`;

  let message = `Synced ${synced} prompt(s) from ${fileList}`;
  if (envFilter && envFilter !== "all") {
    message += " for the selected environment";
  }
  if (projectFilter && projectFilter !== "all") {
    message += " for the selected project (all environments)";
  }
  if (createdSince) {
    message += ` created on or after ${createdSince.toISOString()}`;
  }
  if (skipped > 0) message += ` (${skipped} skipped with empty prompt text)`;
  if (input.duplicatesDropped > 0) {
    message += `. Dropped ${input.duplicatesDropped} duplicate id(s) across files.`;
  }
  if (input.skippedFiles.length > 0) {
    const names = input.skippedFiles.map((s) => path.basename(s.filePath)).join(", ");
    message += `. Skipped ${input.skippedFiles.length} non-task file(s): ${names}.`;
  }
  if (userSync.added > 0 || userSync.updated > 0) {
    message += `. Users: ${userSync.added} added, ${userSync.updated} updated in users/users.json (${userSync.total} total).`;
  } else if (userSync.candidatesSeen > 0) {
    message += `. Users: all ${userSync.candidatesSeen} author(s) already in users/users.json.`;
  }

  return {
    filePath: input.filePaths[0] ?? null,
    filePaths: input.filePaths,
    synced,
    skipped,
    duplicatesDropped: input.duplicatesDropped,
    skippedFiles: input.skippedFiles,
    usersAdded: userSync.added,
    usersUpdated: userSync.updated,
    message,
  };
}

export async function ingestPromptsFromPromptsDirectories(
  prisma: PrismaClient,
): Promise<ImportPromptsResult> {
  const filePaths = listPromptsDirectoryImportFiles();

  if (filePaths.length === 0) {
    return {
      filePath: null,
      filePaths: [],
      synced: 0,
      skipped: 0,
      duplicatesDropped: 0,
      skippedFiles: [],
      usersAdded: 0,
      usersUpdated: 0,
      message:
        "No .json or .csv files found in Prompts/ or prompts/. Add prompt exports to those folders first.",
    };
  }

  const { rows, duplicatesDropped, skippedFiles } = mergeRowsDedupeById(filePaths);
  return ingestMergedPromptRows(prisma, {
    filePaths,
    rows,
    duplicatesDropped,
    skippedFiles,
  });
}

export async function ingestPromptsFromPromptsDirectoriesForEnv(
  prisma: PrismaClient,
  envFilter: EnvFilter,
  options?: { createdSince?: Date },
): Promise<ImportPromptsResult> {
  const createdSince = options?.createdSince;
  const filePaths = listPromptsDirectoryImportFiles();

  if (filePaths.length === 0) {
    return {
      filePath: null,
      filePaths: [],
      synced: 0,
      skipped: 0,
      duplicatesDropped: 0,
      skippedFiles: [],
      usersAdded: 0,
      usersUpdated: 0,
      message:
        "No .json or .csv files found in Prompts/ or prompts/. Add prompt exports to those folders first.",
    };
  }

  const { rows, duplicatesDropped, skippedFiles } = mergeRowsDedupeById(filePaths);
  if (rows.length === 0) {
    return {
      filePath: filePaths[0] ?? null,
      filePaths,
      synced: 0,
      skipped: 0,
      duplicatesDropped,
      skippedFiles,
      usersAdded: 0,
      usersUpdated: 0,
      message: "No prompt task rows could be imported from disk.",
    };
  }

  let matching = rows.filter(({ row }) => taskRowMatchesEnv(row, envFilter));
  if (createdSince) {
    matching = matching.filter(({ row }) => taskRowMatchesCreatedSince(row, createdSince));
  }
  if (matching.length === 0) {
    return {
      filePath: filePaths[0] ?? null,
      filePaths,
      synced: 0,
      skipped: 0,
      duplicatesDropped,
      skippedFiles,
      usersAdded: 0,
      usersUpdated: 0,
      message: createdSince
        ? "No prompt rows on disk matched the selected environment and date window."
        : "No prompt rows on disk matched the selected environment.",
    };
  }

  return ingestMergedPromptRows(prisma, {
    filePaths,
    rows: matching,
    duplicatesDropped,
    skippedFiles,
    envFilter,
    createdSince,
  });
}

export async function ingestPromptsFromPromptsDirectoriesForProject(
  prisma: PrismaClient,
  projectFilter: ProjectFilter,
  options?: { createdSince?: Date },
): Promise<ImportPromptsResult> {
  const createdSince = options?.createdSince;
  const allFilePaths = listPromptsDirectoryImportFiles();
  const filePaths =
    projectFilter === "all"
      ? allFilePaths
      : allFilePaths.filter((filePath) =>
          projectMatchesFilter(
            { projectKey: projectKeyFromPromptImportPath(filePath) },
            projectFilter,
          ),
        );

  if (filePaths.length === 0) {
    return {
      filePath: null,
      filePaths: [],
      synced: 0,
      skipped: 0,
      duplicatesDropped: 0,
      skippedFiles: [],
      usersAdded: 0,
      usersUpdated: 0,
      message:
        projectFilter === "all"
          ? "No .json or .csv files found in Prompts/ or prompts/. Add prompt exports to those folders first."
          : "No prompt import files on disk matched the selected project.",
    };
  }

  const { rows, duplicatesDropped, skippedFiles } = mergeRowsDedupeById(filePaths);
  if (rows.length === 0) {
    return {
      filePath: filePaths[0] ?? null,
      filePaths,
      synced: 0,
      skipped: 0,
      duplicatesDropped,
      skippedFiles,
      usersAdded: 0,
      usersUpdated: 0,
      message: "No prompt task rows could be imported from disk.",
    };
  }

  let matching = rows;
  if (projectFilter !== "all") {
    matching = matching.filter(({ projectKey }) =>
      projectMatchesFilter({ projectKey }, projectFilter),
    );
  }
  if (createdSince) {
    matching = matching.filter(({ row }) => taskRowMatchesCreatedSince(row, createdSince));
  }
  if (matching.length === 0) {
    return {
      filePath: filePaths[0] ?? null,
      filePaths,
      synced: 0,
      skipped: 0,
      duplicatesDropped,
      skippedFiles,
      usersAdded: 0,
      usersUpdated: 0,
      message: createdSince
        ? "No prompt rows on disk matched the selected project and date window."
        : "No prompt rows on disk matched the selected project.",
    };
  }

  return ingestMergedPromptRows(prisma, {
    filePaths,
    rows: matching,
    duplicatesDropped,
    skippedFiles,
    projectFilter,
    createdSince,
  });
}

/**
 * @deprecated Prefer {@link ingestPromptsFromPromptsDirectories}. Kept for scripts that target a single legacy path.
 * Loads `prompts/prompts.json` or `Prompts/prompts.json` only (no multi-file scan).
 */
export async function importPromptsFromJson(
  prisma: PrismaClient,
): Promise<ImportPromptsResult> {
  const filePath = resolvePromptsJsonPath();
  if (!filePath) {
    return {
      filePath: null,
      filePaths: [],
      synced: 0,
      skipped: 0,
      duplicatesDropped: 0,
      skippedFiles: [],
      usersAdded: 0,
      usersUpdated: 0,
      message:
        "No prompts.json found at prompts/prompts.json or Prompts/prompts.json",
    };
  }

  const { rows, duplicatesDropped, skippedFiles } = mergeRowsDedupeById([filePath]);
  const guidelineId = await getOrCreateDatasetGuideline(prisma);
  const { synced, skipped } = await upsertTaskRows(prisma, rows, guidelineId);
  const userSync = syncUsersFromPromptImportRows(rows);

  let message = `Synced ${synced} prompts from ${filePath} (${skipped} skipped with empty prompt text).`;
  if (userSync.added > 0 || userSync.updated > 0) {
    message += ` Users: ${userSync.added} added, ${userSync.updated} updated in users/users.json.`;
  }

  return {
    filePath,
    filePaths: [filePath],
    synced,
    skipped,
    duplicatesDropped,
    skippedFiles,
    usersAdded: userSync.added,
    usersUpdated: userSync.updated,
    message,
  };
}
