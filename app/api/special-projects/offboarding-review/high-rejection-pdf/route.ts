import { NextResponse } from "next/server";
import { z } from "zod";
import { loadOffboardingHighRejectionPdfInput } from "@/lib/offboarding-review-high-rejection-pdf-data";

const bodySchema = z.object({
  userId: z.string().trim().min(1),
  displayName: z.string().trim().nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
  source: z.string().trim().nullable().optional(),
  conclusion: z.string().trim().nullable().optional(),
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

    const report = await loadOffboardingHighRejectionPdfInput({
      userId: parsed.data.userId,
      displayName: parsed.data.displayName ?? null,
      email: parsed.data.email ?? null,
      notes: parsed.data.notes ?? null,
      source: parsed.data.source ?? null,
      conclusion: parsed.data.conclusion ?? null,
    });

    return NextResponse.json({ report });
  } catch (error) {
    if (error instanceof Error && error.message.includes("No high rejection report")) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    const message =
      error instanceof Error ? error.message : "Failed to build high rejection PDF.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
