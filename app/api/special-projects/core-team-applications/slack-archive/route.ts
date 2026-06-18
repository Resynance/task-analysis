import { NextResponse } from "next/server";
import { loadCoreTeamApplicationsSlackArchiveStatus } from "@/lib/core-team-applications-slackdump";

export async function GET() {
  return NextResponse.json(loadCoreTeamApplicationsSlackArchiveStatus());
}
