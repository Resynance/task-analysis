import type { Prisma } from "@/generated/prisma/client";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  listFeedbackCsvFiles,
  parseFeedbackCsvFile,
  projectAndEnvFromFeedbackCsvPath,
  type FeedbackCsvRow,
} from "@/lib/dataset/feedback-csv";
import { envMatchesFilter, type EnvFilter } from "@/lib/task-environment";
import {
  projectMatchesFilter,
  type ProjectFilter,
} from "@/lib/task-project";

function toBool(raw: string | null | undefined): boolean | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (v === "true") return true;
  if (v === "false") return false;
  return null;
}

function buildExtra(row: FeedbackCsvRow): Record<string, unknown> {
  return {
    is_positive: toBool(row.is_positive),
    is_helpful: toBool(row.is_helpful),
    is_admin: toBool(row.is_admin),
    prompt_quality_rating: row.prompt_quality_rating ?? null,
    rejection_reason: row.rejection_reason ?? null,
    rejection_reason_label: row.rejection_reason_label ?? null,
    is_disputed: toBool(row.is_disputed),
    dispute_status: row.dispute_status ?? null,
    dispute_reason: row.dispute_reason ?? null,
    dispute_resolution_reason: row.dispute_resolution_reason ?? null,
    dispute_resolved_at: row.dispute_resolved_at ?? null,
  };
}

function buildExtraWithImportPath(
  row: FeedbackCsvRow,
  projectKey: string,
  envKey: string,
): Prisma.InputJsonValue {
  return {
    ...buildExtra(row),
    import_project_key: projectKey,
    import_env_key: envKey,
  } as Prisma.InputJsonValue;
}

function bodyFromRow(row: FeedbackCsvRow): string {
  return (row.feedback_content ?? "").trim();
}

export type ImportFeedbackResult = {
  filePaths: string[];
  synced: number;
  skipped: number;
  duplicatesDropped: number;
  message: string;
};

function feedbackRowMatchesCreatedSince(
  row: FeedbackCsvRow,
  createdSince: Date,
): boolean {
  const created = row.created_at?.trim();
  if (!created) return false;
  const ms = Date.parse(created);
  return Number.isFinite(ms) && ms >= createdSince.getTime();
}

export async function ingestFeedbackFromFeedbackDirectory(
  prisma: PrismaClient,
  options?: {
    envFilter?: EnvFilter;
    projectFilter?: ProjectFilter;
    createdSince?: Date;
  },
): Promise<ImportFeedbackResult> {
  const envFilter = options?.envFilter;
  const projectFilter = options?.projectFilter;
  const createdSince = options?.createdSince;
  const allFilePaths = listFeedbackCsvFiles();
  const filePaths = allFilePaths.filter((filePath) => {
    const { projectKey, envKey } = projectAndEnvFromFeedbackCsvPath(filePath);
    if (projectFilter && projectFilter !== "all") {
      if (!projectMatchesFilter({ projectKey }, projectFilter)) return false;
    }
    if (envFilter && envFilter !== "all") {
      if (!envMatchesFilter(envKey, envFilter)) return false;
    }
    return true;
  });

  if (filePaths.length === 0) {
    return {
      filePaths: [],
      synced: 0,
      skipped: 0,
      duplicatesDropped: 0,
      message: projectFilter && projectFilter !== "all"
        ? "No feedback CSV files matched the selected project."
        : envFilter && envFilter !== "all"
          ? "No feedback CSV files matched the selected environment."
          : "No feedback CSVs found. Add `feedback/*.csv` (export drops), `feedback/samples/*.csv` (tracked fixtures), or `feedback/<project>/*.csv` (local exports; see `.gitignore`).",
    };
  }

  const byId = new Map<
    string,
    { row: FeedbackCsvRow; envKey: string; projectKey: string }
  >();
  let duplicatesDropped = 0;
  for (const filePath of filePaths) {
    const { projectKey, envKey } = projectAndEnvFromFeedbackCsvPath(filePath);
    for (const row of parseFeedbackCsvFile(filePath)) {
      if (byId.has(row.feedback_id)) {
        duplicatesDropped += 1;
      } else {
        byId.set(row.feedback_id, { row, envKey, projectKey });
      }
    }
  }

  let synced = 0;
  let skipped = 0;
  let skippedOutsideWindow = 0;
  for (const { row, envKey, projectKey } of byId.values()) {
    if (createdSince && !feedbackRowMatchesCreatedSince(row, createdSince)) {
      skippedOutsideWindow += 1;
      continue;
    }
    const body = bodyFromRow(row);
    if (!body) {
      skipped += 1;
      continue;
    }
    const sourceCreated =
      row.created_at && !Number.isNaN(Date.parse(row.created_at))
        ? new Date(row.created_at)
        : null;
    const extra = buildExtraWithImportPath(row, projectKey, envKey);
    const taskId = row.task_id ?? null;
    const taskKey = row.task_key ?? null;
    const createdById = row.created_by_id ?? null;
    const createdByName = row.created_by_name ?? null;
    const createdByEmail = row.created_by_email ?? null;

    // Prisma 7 + SQLite driver adapter: `upsert`/`create` validation may reject scalar
    // `projectKey` / `envKey`. Omit them from the delegate args and set columns via SQL.
    const createData: Prisma.FeedbackUncheckedCreateInput = {
      body,
      sourceFeedbackId: row.feedback_id,
      taskId,
      taskKey,
      createdById,
      createdByName,
      createdByEmail,
      sourceCreated,
      extra,
    };
    const updateData: Prisma.FeedbackUncheckedUpdateInput = {
      body,
      taskId,
      taskKey,
      createdById,
      createdByName,
      createdByEmail,
      sourceCreated,
      extra,
    };

    await prisma.feedback.upsert({
      where: { sourceFeedbackId: row.feedback_id },
      create: createData,
      update: updateData,
    });

    await prisma.$executeRaw`
      UPDATE "Feedback"
      SET "projectKey" = ${projectKey}, "envKey" = ${envKey}
      WHERE "sourceFeedbackId" = ${row.feedback_id}
    `;
    synced += 1;
  }

  let message = `Synced ${synced} feedback row(s) from ${filePaths.length} csv file(s)`;
  if (projectFilter && projectFilter !== "all") {
    message += " for the selected project (all environments)";
  } else if (envFilter && envFilter !== "all") {
    message += " for the selected environment";
  }
  if (createdSince) {
    message += ` created on or after ${createdSince.toISOString()}`;
  }
  if (skipped > 0) message += ` (${skipped} skipped with empty feedback content)`;
  if (skippedOutsideWindow > 0) {
    message += ` (${skippedOutsideWindow} outside the date window)`;
  }
  if (duplicatesDropped > 0) {
    message += `. Dropped ${duplicatesDropped} duplicate feedback_id row(s).`;
  }

  return { filePaths, synced, skipped, duplicatesDropped, message };
}
