import { NextResponse } from "next/server";
import { z } from "zod";
import { loadOffboardingQaProvidedFeedbackPdfInput } from "@/lib/offboarding-qa-provided-feedback-pdf-data";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  cookie: z.string().trim().optional(),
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

    const report = await loadOffboardingQaProvidedFeedbackPdfInput(prisma, {
      userId: parsed.data.userId,
      displayName: parsed.data.displayName ?? null,
      email: parsed.data.email ?? null,
      cookie: parsed.data.cookie ?? null,
    });

    return NextResponse.json({ report });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to build QA feedback PDF report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
