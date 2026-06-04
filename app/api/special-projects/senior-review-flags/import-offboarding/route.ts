import { NextResponse } from "next/server";
import { z } from "zod";
import { importSeniorReviewFlagPersonToOffboarding } from "@/lib/senior-review-flags-offboarding-import";
import { getSeniorReviewFlagsDashboard } from "@/lib/senior-review-flags";
import { prisma } from "@/lib/prisma";

const bodySchema = z
  .object({
    creatorId: z.string().trim().min(1).optional(),
    email: z.string().trim().min(1).optional(),
    statuses: z
      .array(z.enum(["pending", "confirmed", "dismissed"]))
      .min(1)
      .optional(),
    roster: z.enum(["task_writers", "qa_feedback"]).optional(),
    roleLabel: z.string().trim().min(1).optional(),
  })
  .refine((value) => Boolean(value.creatorId || value.email), {
    message: "Provide creatorId or email for the flagged author.",
  });

export async function POST(req: Request) {
  try {
    const snapshot = getSeniorReviewFlagsDashboard();
    if (!snapshot) {
      return NextResponse.json(
        { error: "No senior review flags snapshot on disk yet." },
        { status: 404 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const result = await importSeniorReviewFlagPersonToOffboarding(prisma, {
      snapshot,
      roster: parsed.data.roster ?? "task_writers",
      creatorId: parsed.data.creatorId ?? null,
      email: parsed.data.email ?? null,
      statuses: parsed.data.statuses,
      roleLabel: parsed.data.roleLabel,
    });

    if (result.kind === "no_creator_identity") {
      return NextResponse.json(
        { error: "Flagged task author has no Fleet id or email.", result },
        { status: 400 },
      );
    }
    if (result.kind === "not_in_users_json") {
      return NextResponse.json(
        {
          error: "Author not found in users.json — cannot add to offboarding review.",
          result,
        },
        { status: 404 },
      );
    }

    return NextResponse.json({ result });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to import writer into offboarding review";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
