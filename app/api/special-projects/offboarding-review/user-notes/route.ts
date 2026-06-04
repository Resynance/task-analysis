import { NextResponse } from "next/server";
import { z } from "zod";
import { upsertOffboardingReviewUserNotes } from "@/lib/offboarding-review-user-notes";

const bodySchema = z.object({
  userId: z.string().trim().nullable().optional(),
  email: z.string().trim().nullable().optional(),
  rowId: z.string().trim().min(1),
  notes: z.string().nullable(),
  roster: z.enum(["task_writers", "qa_feedback"]).optional(),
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

    const email =
      parsed.data.email && parsed.data.email.includes("@")
        ? parsed.data.email.toLowerCase()
        : null;

    const { userKey, notes } = await upsertOffboardingReviewUserNotes({
      roster: parsed.data.roster ?? "task_writers",
      userId: parsed.data.userId ?? null,
      csvEmail: email,
      rowId: parsed.data.rowId,
      notes: parsed.data.notes ?? null,
    });

    return NextResponse.json({ userKey, notes });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update user notes";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
