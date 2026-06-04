import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchOffboardingQaFeedbackConflicts } from "@/lib/offboarding-review-qa-feedback-conflicts";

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

    const result = await fetchOffboardingQaFeedbackConflicts({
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
        : "Failed to fetch QA feedback conflict data";
    const status = message.includes("not configured") ? 503 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
