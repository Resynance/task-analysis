import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { syncOffboardingUserTasksAndStats } from "@/lib/offboarding-review-fetch-user-tasks";
import type { SeniorReviewFlagsOffboardingTasksFetch } from "@/lib/senior-review-flags-types";
import { importWriterQualityFlaggedWriterToOffboarding } from "@/lib/writer-quality-analysis-offboarding-import";
import type { WriterQualityFlaggedWriter } from "@/lib/writer-quality-analysis-types";
import { prisma } from "@/lib/prisma";

const writerSchema = z.object({
  key: z.string().trim().min(1),
  displayLabel: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  userId: z.string().trim().min(1).nullable().optional(),
  matchedInUsersJson: z.boolean(),
  flagCount: z.number().int().min(1),
  latestFlagIso: z.string().nullable().optional(),
  slackMentions: z.array(z.string()),
  flagEvents: z.array(
    z.object({
      tsIso: z.string(),
      textExcerpt: z.string(),
    }),
  ),
  tasksLast7Days: z.array(
    z.object({
      id: z.string(),
      sourceKey: z.string().nullable(),
      projectKey: z.string(),
      envKey: z.string().nullable(),
      envLabel: z.string(),
      score: z.string().nullable(),
      lifecycleStatus: z.string().nullable(),
      lifecycleLabel: z.string(),
      createdAtIso: z.string(),
      sourceCreatedIso: z.string().nullable(),
    }),
  ),
  taskCountLast7Days: z.number().int().min(0),
});

const bodySchema = z.object({
  writer: writerSchema,
  channelName: z.string().trim().min(1).optional(),
  windowDays: z.number().int().min(1).optional(),
});

async function fetchTasksForImportedWriter(input: {
  userId: string;
  displayName: string;
  email: string | null;
}): Promise<SeniorReviewFlagsOffboardingTasksFetch> {
  try {
    const cookie = await resolveFleetCookieForRequest();
    const synced = await syncOffboardingUserTasksAndStats(prisma, {
      cookie,
      userId: input.userId,
      displayName: input.displayName,
      email: input.email,
    });
    return {
      ok: true,
      taskCount: synced.taskCount,
      ingestedCount: synced.ingestedCount,
      missingCount: synced.missingCount,
      fetchedAtIso: synced.fetchedAtIso ?? new Date().toISOString(),
      ingestMessage: synced.ingest.message,
      expertTaskStatsError: synced.expertTaskStatsError,
    };
  } catch (error) {
    const { error: message } = fleetSessionErrorJson(error);
    return { ok: false, error: message };
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const writer = parsed.data.writer as WriterQualityFlaggedWriter;
    const result = await importWriterQualityFlaggedWriterToOffboarding(prisma, {
      writer,
      channelName: parsed.data.channelName ?? "writer-quality-alerts",
      windowDays: parsed.data.windowDays ?? 7,
    });

    if (result.kind === "no_identity") {
      return NextResponse.json(
        { error: "Writer has no Fleet id or email.", result },
        { status: 400 },
      );
    }
    if (result.kind === "not_in_users_json") {
      return NextResponse.json(
        {
          error: "Writer not found in users.json — cannot add to offboarding review.",
          result,
        },
        { status: 404 },
      );
    }

    if (result.kind === "imported") {
      const tasksFetch = await fetchTasksForImportedWriter({
        userId: result.userId,
        displayName: result.displayName,
        email: result.email,
      });
      return NextResponse.json({ result: { ...result, tasksFetch } });
    }

    return NextResponse.json({ result });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to import writer into offboarding review";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
