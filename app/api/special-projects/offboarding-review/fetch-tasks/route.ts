import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchAndSaveOffboardingUserFleetTasks } from "@/lib/offboarding-review-fleet-tasks";
import { refreshOffboardingExpertTaskStatsForUser } from "@/lib/offboarding-review";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  cookie: z.string().trim().min(1),
  userId: z.string().trim().min(1),
  displayName: z.string().trim().nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const result = await fetchAndSaveOffboardingUserFleetTasks(prisma, {
      cookie: parsed.data.cookie,
      userId: parsed.data.userId,
      displayName: parsed.data.displayName ?? null,
      email: parsed.data.email ?? null,
    });

    let expertTaskStats = null;
    let expertTaskStatsError: string | null = null;
    try {
      expertTaskStats = await refreshOffboardingExpertTaskStatsForUser({
        cookie: parsed.data.cookie,
        userId: parsed.data.userId,
      });
    } catch (error) {
      expertTaskStatsError =
        error instanceof Error
          ? error.message
          : "Failed to load average time per task from Fleet profile.";
    }

    return NextResponse.json({
      taskCount: result.payload.taskCount,
      ingestedCount: result.payload.ingestedCount,
      missingCount: result.payload.missingCount,
      fetchedAtIso: result.payload.fetchedAtIso,
      teamId: result.payload.teamId,
      savedPath: result.savedPath,
      fleetExpertUrl: result.fleetExpertUrl,
      tasks: result.payload.tasks,
      expertTaskStats,
      expertTaskStatsError,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch Fleet tasks";
    const status = message.includes("not configured") ? 503 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
