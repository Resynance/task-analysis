import { NextResponse } from "next/server";
import { getSeniorReviewFlagsDashboard } from "@/lib/senior-review-flags";
import { seniorReviewFlagsSummary } from "@/lib/senior-review-flags-shared";

export async function GET() {
  const snapshot = getSeniorReviewFlagsDashboard();
  if (!snapshot) {
    return NextResponse.json(
      { error: "No senior review flags snapshot on disk yet." },
      { status: 404 },
    );
  }

  return NextResponse.json({
    snapshot,
    summary: seniorReviewFlagsSummary(snapshot),
  });
}
