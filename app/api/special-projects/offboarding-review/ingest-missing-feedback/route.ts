import { NextResponse } from "next/server";
import { z } from "zod";
import { ingestMissingOffboardingUserFeedback } from "@/lib/offboarding-ingest-missing-feedback";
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

    const result = await ingestMissingOffboardingUserFeedback(prisma, {
      cookie: parsed.data.cookie,
      userId: parsed.data.userId,
      displayName: parsed.data.displayName ?? null,
      email: parsed.data.email ?? null,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to ingest missing Fleet QA feedback";
    const status = message.includes("not configured") ? 503 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
