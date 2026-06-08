import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { fetchAndSaveOffboardingUserFleetFeedback } from "@/lib/offboarding-review-fleet-feedback";
import { prisma } from "@/lib/prisma";

/** @deprecated Prefer `POST …/fetch-feedback` (Get My Feedback). Kept for API compatibility. */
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
      userId: result.payload.userId,
      displayName: result.payload.displayName,
      email: result.payload.email,
      fetchedAtIso: result.payload.fetchedAtIso,
      teamId: result.payload.teamId,
      fleetExpertUrl: result.fleetExpertUrl,
      summary: {
        total: result.payload.feedbackCount,
        approvedCount: result.payload.approvedCount,
        rejectedCount: result.payload.rejectedCount,
        ingestedCount: result.payload.ingestedCount,
        missingCount: result.payload.missingCount,
      },
      feedback: result.payload.feedback,
    });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
