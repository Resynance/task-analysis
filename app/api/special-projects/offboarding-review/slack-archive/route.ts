import { NextResponse } from "next/server";
import { loadOffboardingReviewSlackArchiveStatus } from "@/lib/offboarding-review-slackdump";
import { OFFBOARDING_REVIEW_SLACK_CHANNEL_NAME } from "@/lib/offboarding-review-slack-channel";

export const runtime = "nodejs";

export async function GET() {
  const status = loadOffboardingReviewSlackArchiveStatus();
  return NextResponse.json({
    ...status,
    channelName: OFFBOARDING_REVIEW_SLACK_CHANNEL_NAME,
  });
}
