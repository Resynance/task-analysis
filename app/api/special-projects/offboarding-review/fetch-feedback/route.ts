import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { fetchAndSaveOffboardingUserFleetFeedback } from "@/lib/offboarding-review-fleet-feedback";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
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

    const cookie = await resolveFleetCookieForRequest();
    const result = await fetchAndSaveOffboardingUserFleetFeedback(prisma, {
      cookie,
      userId: parsed.data.userId,
      displayName: parsed.data.displayName ?? null,
      email: parsed.data.email ?? null,
    });

    return NextResponse.json({
      feedbackCount: result.payload.feedbackCount,
      ingestedCount: result.payload.ingestedCount,
      missingCount: result.payload.missingCount,
      approvedCount: result.payload.approvedCount,
      rejectedCount: result.payload.rejectedCount,
      fetchedAtIso: result.payload.fetchedAtIso,
      teamId: result.payload.teamId,
      savedPath: result.savedPath,
      fleetExpertUrl: result.fleetExpertUrl,
      feedback: result.payload.feedback,
    });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
