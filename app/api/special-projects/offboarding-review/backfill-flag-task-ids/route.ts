import { NextResponse } from "next/server";
import { z } from "zod";
import { backfillOffboardingFlagImportTaskIds } from "@/lib/offboarding-review-flag-task-ids";

const postSchema = z.object({
  roster: z.enum(["task_writers", "qa_feedback"]).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const result = await backfillOffboardingFlagImportTaskIds(
      parsed.data.roster ?? "task_writers",
    );

    if (!result.snapshotAvailable) {
      return NextResponse.json({
        result,
        warning:
          "No senior review flags snapshot on disk. Refresh flags on the Senior Review Flags page first.",
      });
    }

    return NextResponse.json({ result });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to backfill flag task ids";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
