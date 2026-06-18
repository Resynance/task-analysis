import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { syncOffboardingUserTasksAndStats } from "@/lib/offboarding-review-fetch-user-tasks";
import { importSeniorReviewFlagPersonToOffboarding } from "@/lib/senior-review-flags-offboarding-import";
import { getSeniorReviewFlagsDashboard } from "@/lib/senior-review-flags";
import type { SeniorReviewFlagsOffboardingTasksFetch } from "@/lib/senior-review-flags-types";
import { prisma } from "@/lib/prisma";

const bodySchema = z
  .object({
    creatorId: z.string().trim().min(1).optional(),
    email: z.string().trim().min(1).optional(),
    statuses: z
      .array(z.enum(["pending", "confirmed", "dismissed"]))
      .min(1)
      .optional(),
    roster: z.enum(["task_writers", "qa_feedback"]).optional(),
    roleLabel: z.string().trim().min(1).optional(),
  })
  .refine((value) => Boolean(value.creatorId || value.email), {
    message: "Provide creatorId or email for the flagged author.",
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
    const snapshot = getSeniorReviewFlagsDashboard();
    if (!snapshot) {
      return NextResponse.json(
        { error: "No senior review flags snapshot on disk yet." },
        { status: 404 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const cookie = await resolveFleetCookieForRequest().catch(() => null);

    const result = await importSeniorReviewFlagPersonToOffboarding(prisma, {
      snapshot,
      roster: parsed.data.roster ?? "task_writers",
      creatorId: parsed.data.creatorId ?? null,
      email: parsed.data.email ?? null,
      statuses: parsed.data.statuses,
      roleLabel: parsed.data.roleLabel,
      cookie,
    });

    if (result.kind === "no_creator_identity") {
      return NextResponse.json(
        { error: "Flagged task author has no Fleet id or email.", result },
        { status: 400 },
      );
    }
    if (result.kind === "not_in_users_json") {
      return NextResponse.json(
        {
          error:
            "Author not found in users.json or Fleet — cannot add to offboarding review.",
          result,
        },
        { status: 404 },
      );
    }

    if (
      result.kind === "imported" &&
      parsed.data.roster === "task_writers"
    ) {
      const tasksFetch = await fetchTasksForImportedWriter({
        userId: result.row.userId,
        displayName: result.row.displayName,
        email: result.row.email,
      });
      return NextResponse.json({
        result: { ...result, tasksFetch },
      });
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
