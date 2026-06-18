import type { Prisma } from "@/generated/prisma/client";
import type { PrismaClient } from "@/generated/prisma/client";
import type { FleetUserProvidedQaFeedbackRow } from "@/lib/fleet-user-provided-feedback";
import {
  promptQualityRatingFromFeedbackData,
  rejectionReasonFromFeedbackData,
} from "@/lib/fleet-recent-task-timeline";
import { writerHelpfulFromFeedbackData } from "@/lib/feedback-writer-helpful";

export type FleetFeedbackIngestStatus = "ingested" | "missing";

export type FleetUserProvidedQaFeedbackWithIngest = FleetUserProvidedQaFeedbackRow & {
  ingestStatus: FleetFeedbackIngestStatus;
  /** Local `Feedback.id` when ingested. */
  localFeedbackId: string | null;
};

export type FeedbackIngestLookup = Map<string, string>;

export function fleetFeedbackSourceId(fleetFeedbackId: number): string {
  return String(fleetFeedbackId);
}

export async function loadFeedbackIngestLookup(
  prisma: PrismaClient,
): Promise<FeedbackIngestLookup> {
  const rows = await prisma.feedback.findMany({
    select: { id: true, sourceFeedbackId: true },
  });

  const lookup: FeedbackIngestLookup = new Map();
  for (const row of rows) {
    const key = row.sourceFeedbackId?.trim().toLowerCase();
    if (key) lookup.set(key, row.id);
  }
  return lookup;
}

export function resolveFleetFeedbackIngestStatus(
  row: FleetUserProvidedQaFeedbackRow,
  lookup: FeedbackIngestLookup,
): Pick<FleetUserProvidedQaFeedbackWithIngest, "ingestStatus" | "localFeedbackId"> {
  const localFeedbackId =
    lookup.get(fleetFeedbackSourceId(row.id).toLowerCase()) ?? null;
  return {
    ingestStatus: localFeedbackId ? "ingested" : "missing",
    localFeedbackId,
  };
}

export function annotateFleetFeedbackWithIngestStatus(
  rows: FleetUserProvidedQaFeedbackRow[],
  lookup: FeedbackIngestLookup,
): FleetUserProvidedQaFeedbackWithIngest[] {
  return rows.map((row) => ({
    ...row,
    ...resolveFleetFeedbackIngestStatus(row, lookup),
  }));
}

export function summarizeFleetFeedbackIngest(
  rows: FleetUserProvidedQaFeedbackWithIngest[],
): {
  ingestedCount: number;
  missingCount: number;
} {
  let ingestedCount = 0;
  let missingCount = 0;
  for (const row of rows) {
    if (row.ingestStatus === "ingested") ingestedCount += 1;
    else missingCount += 1;
  }
  return { ingestedCount, missingCount };
}

function rejectionReasonCodeFromFeedbackData(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const code = (data as Record<string, unknown>).rejection_reason;
  return typeof code === "string" && code.trim() ? code.trim() : null;
}

export function fleetProvidedFeedbackToPrismaExtra(
  row: FleetUserProvidedQaFeedbackRow,
  projectKey: string,
): Prisma.InputJsonValue {
  return {
    is_positive: row.isPositive,
    is_admin: row.isAdmin,
    is_system: row.isSystem,
    is_helpful: writerHelpfulFromFeedbackData(row.feedbackData),
    prompt_quality_rating:
      row.promptQualityRating ??
      promptQualityRatingFromFeedbackData(row.feedbackData),
    rejection_reason: rejectionReasonCodeFromFeedbackData(row.feedbackData),
    rejection_reason_label: rejectionReasonFromFeedbackData(row.feedbackData),
    import_project_key: projectKey,
    import_env_key: row.envKey?.trim() ?? "",
    import_source: "fleet-supabase",
    fleet_feedback_id: row.id,
    task_scenario_id: row.taskScenarioId,
    scenario_title: row.scenarioTitle,
    user_story: row.userStory,
    qa_tool_use_workflow: row.qaToolUseWorkflow ?? null,
    proposed_prompt_changes: row.proposedPromptChanges ?? null,
    proposed_verifier_changes: row.proposedVerifierChanges ?? null,
  } as Prisma.InputJsonValue;
}

export type FleetProvidedFeedbackImportRow = {
  sourceFeedbackId: string;
  body: string;
  taskId: string | null;
  taskKey: string | null;
  createdById: string | null;
  createdByName: string | null;
  createdByEmail: string | null;
  sourceCreated: Date | null;
  projectKey: string;
  envKey: string | null;
  extra: Prisma.InputJsonValue;
};

export function fleetProvidedFeedbackToImportRow(
  row: FleetUserProvidedQaFeedbackRow,
  meta: {
    userId: string;
    displayName: string | null;
    email: string | null;
  },
): FleetProvidedFeedbackImportRow | null {
  const body = row.feedbackContent?.trim() ?? "";
  if (!body) return null;

  const projectKey = row.projectKey?.trim() || "unknown";
  const sourceCreated =
    row.createdAt && !Number.isNaN(Date.parse(row.createdAt))
      ? new Date(row.createdAt)
      : null;

  return {
    sourceFeedbackId: fleetFeedbackSourceId(row.id),
    body,
    taskId: row.evalTaskId,
    taskKey: row.taskKey,
    createdById: meta.userId,
    createdByName: meta.displayName,
    createdByEmail: meta.email,
    sourceCreated,
    projectKey,
    envKey: row.envKey?.trim() || null,
    extra: fleetProvidedFeedbackToPrismaExtra(row, projectKey),
  };
}

export async function upsertFleetProvidedFeedbackImportRows(
  prisma: PrismaClient,
  rows: FleetProvidedFeedbackImportRow[],
): Promise<{ synced: number; skipped: number }> {
  let synced = 0;
  let skipped = 0;

  for (const row of rows) {
    if (!row.body.trim()) {
      skipped += 1;
      continue;
    }

    const createData: Prisma.FeedbackUncheckedCreateInput = {
      body: row.body,
      sourceFeedbackId: row.sourceFeedbackId,
      taskId: row.taskId,
      taskKey: row.taskKey,
      createdById: row.createdById,
      createdByName: row.createdByName,
      createdByEmail: row.createdByEmail,
      sourceCreated: row.sourceCreated,
      extra: row.extra,
    };
    const updateData: Prisma.FeedbackUncheckedUpdateInput = {
      body: row.body,
      taskId: row.taskId,
      taskKey: row.taskKey,
      createdById: row.createdById,
      createdByName: row.createdByName,
      createdByEmail: row.createdByEmail,
      sourceCreated: row.sourceCreated,
      extra: row.extra,
    };

    await prisma.feedback.upsert({
      where: { sourceFeedbackId: row.sourceFeedbackId },
      create: createData,
      update: updateData,
    });

    await prisma.$executeRaw`
      UPDATE "Feedback"
      SET "projectKey" = ${row.projectKey}, "envKey" = ${row.envKey ?? ""}
      WHERE "sourceFeedbackId" = ${row.sourceFeedbackId}
    `;
    synced += 1;
  }

  return { synced, skipped };
}
