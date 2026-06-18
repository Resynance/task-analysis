import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { resolveMentorshipFleetProfiles } from "@/lib/mentorship-fleet-profile-resolve";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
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
    const result = await resolveMentorshipFleetProfiles({
      prisma,
      cookie,
      userIds: parsed.data.userIds,
    });

    return NextResponse.json(result);
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
