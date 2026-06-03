import { NextResponse } from "next/server";
import {
  getMentorshipSlackRefreshJob,
  startMentorshipSlackRefreshJob,
} from "@/lib/mentorship-slack-refresh-job";

export async function GET() {
  const job = getMentorshipSlackRefreshJob();
  return NextResponse.json({ job });
}

export async function POST() {
  try {
    const started = startMentorshipSlackRefreshJob(process.cwd());
    return NextResponse.json({ job: started });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to start Slack refresh.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
