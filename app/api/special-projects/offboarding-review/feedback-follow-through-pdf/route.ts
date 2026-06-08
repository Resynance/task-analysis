import { NextResponse } from "next/server";
import { z } from "zod";
import { loadOffboardingFeedbackFollowThroughPdfInput } from "@/lib/offboarding-feedback-follow-through-pdf-data";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";

const bodySchema = z.object({
  userId: z.string().trim().min(1),
  displayName: z.string().trim().nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  relevantTaskIds: z.array(z.string().trim().min(1)).optional(),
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
    const report = await loadOffboardingFeedbackFollowThroughPdfInput({
      userId: parsed.data.userId,
      displayName: parsed.data.displayName ?? null,
      email: parsed.data.email ?? null,
      cookie,
      relevantTaskIds: parsed.data.relevantTaskIds,
    });

    return NextResponse.json({ report });
  } catch (error) {
    if (error instanceof Error && error.message.includes("No feedback follow-through")) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
