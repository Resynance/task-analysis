import { NextResponse } from "next/server";
import { z } from "zod";
import { runOffboardingChecksForUser } from "@/lib/offboarding-review";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  mode: z.enum(["authenticity", "similarity", "templating", "both"]).default("both"),
  relevantTaskIds: z.array(z.string().trim().min(1)).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const snapshot = await runOffboardingChecksForUser(prisma, {
      userId: parsed.data.userId,
      email: parsed.data.email ?? null,
      mode: parsed.data.mode,
      relevantTaskIds: parsed.data.relevantTaskIds,
    });
    return NextResponse.json({ snapshot });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to run checks";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
