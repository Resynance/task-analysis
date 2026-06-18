import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getMentorshipSettings,
  upsertMentorshipSettings,
} from "@/lib/mentorship-settings";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  autoResolveFleetDisplayNames: z.boolean(),
});

export async function GET() {
  const settings = await getMentorshipSettings(prisma);
  return NextResponse.json({ settings });
}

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
    const settings = await upsertMentorshipSettings(prisma, parsed.data);
    return NextResponse.json({ settings });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update mentorship settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
