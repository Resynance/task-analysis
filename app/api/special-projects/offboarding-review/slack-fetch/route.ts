import { NextResponse } from "next/server";
import { fetchOffboardingReviewSlackArchive } from "@/lib/offboarding-review-slackdump";
import { OFFBOARDING_REVIEW_SLACK_CHANNEL_NAME } from "@/lib/offboarding-review-slack-channel";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    let forceFullRefresh = false;
    try {
      const body = (await req.json()) as { forceFullRefresh?: boolean };
      forceFullRefresh = body.forceFullRefresh === true;
    } catch {
      // Empty body is fine.
    }

    const result = await fetchOffboardingReviewSlackArchive({ forceFullRefresh });
    return NextResponse.json({
      ok: true,
      channelName: OFFBOARDING_REVIEW_SLACK_CHANNEL_NAME,
      sqlitePath: result.sqlitePath,
      incremental: result.incremental,
    });
  } catch (e) {
    const msg =
      e instanceof Error
        ? e.message
        : "Failed to fetch #offboarding-task-designers archive.";
    console.error("[offboarding-review/slack-fetch]", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
