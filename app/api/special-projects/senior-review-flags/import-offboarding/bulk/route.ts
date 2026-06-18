import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveFleetCookieForRequest } from "@/lib/fleet-session-api";
import { importSeniorReviewFlagWritersToOffboarding } from "@/lib/senior-review-flags-offboarding-import";
import { getSeniorReviewFlagsDashboard } from "@/lib/senior-review-flags";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  roster: z.enum(["task_writers", "qa_feedback"]).optional(),
  reasons: z.array(z.string().trim().min(1)).min(1).optional(),
  statuses: z
    .array(z.enum(["pending", "confirmed", "dismissed"]))
    .min(1)
    .optional(),
});

const DEFAULT_STATUSES = ["pending"] as const;
const DEFAULT_AI_REASONS = ["ai_generated"] as const;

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

    const cookie = await resolveFleetCookieForRequest().catch(() => null);

    const result = await importSeniorReviewFlagWritersToOffboarding(prisma, {
      snapshot,
      roster: parsed.data.roster ?? "task_writers",
      statuses: parsed.data.statuses ?? [...DEFAULT_STATUSES],
      reasons: parsed.data.reasons ?? [...DEFAULT_AI_REASONS],
      cookie,
    });

    return NextResponse.json({ result });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to bulk-import flagged writers into offboarding review";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
