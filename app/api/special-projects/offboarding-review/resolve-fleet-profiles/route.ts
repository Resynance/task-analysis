import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { resolveOffboardingFleetProfiles } from "@/lib/offboarding-review-fleet-profile-resolve";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  roster: z.enum(["task_writers", "qa_feedback"]).optional(),
  userIds: z.array(z.string().trim().min(1)).optional(),
});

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

    const cookie = await resolveFleetCookieForRequest();
    const result = await resolveOffboardingFleetProfiles({
      prisma,
      cookie,
      roster: parsed.data.roster,
      userIds: parsed.data.userIds,
    });

    return NextResponse.json({
      resolved: result.resolved,
      unresolvedUserIds: result.unresolvedUserIds,
      users: result.users,
    });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
