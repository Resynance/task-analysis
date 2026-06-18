import { NextResponse } from "next/server";
import { z } from "zod";
import { removeOffboardingReviewUserFromDashboard } from "@/lib/offboarding-review-remove-user";

export const runtime = "nodejs";

const bodySchema = z
  .object({
    roster: z.enum(["task_writers", "qa_feedback"]).optional(),
    userId: z.string().trim().min(1).nullable().optional(),
    email: z.string().trim().min(1).nullable().optional(),
  })
  .refine((value) => Boolean(value.userId?.trim() || value.email?.trim()), {
    message: "Provide userId or email for the user to remove.",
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

    const roster = parsed.data.roster ?? "task_writers";
    if (roster !== "task_writers") {
      return NextResponse.json(
        { error: "Remove is only supported on the task writers dashboard." },
        { status: 400 },
      );
    }

    const result = await removeOffboardingReviewUserFromDashboard({
      roster,
      userId: parsed.data.userId ?? null,
      email: parsed.data.email ?? null,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to remove user from offboarding review.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
