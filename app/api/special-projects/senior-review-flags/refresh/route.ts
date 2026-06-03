import { NextResponse } from "next/server";
import { z } from "zod";
import { refreshSeniorReviewFlagsFromFleet } from "@/lib/senior-review-flags";
import { seniorReviewFlagsSummary } from "@/lib/senior-review-flags-shared";

const bodySchema = z.object({
  cookie: z.string().trim().min(1),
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

    const { snapshot, savedPath } = await refreshSeniorReviewFlagsFromFleet({
      cookie: parsed.data.cookie,
    });

    return NextResponse.json({
      snapshot,
      summary: seniorReviewFlagsSummary(snapshot),
      savedPath,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to refresh senior review flags";
    const status =
      message.includes("unauthorized") || message.includes("cookie")
        ? 401
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
