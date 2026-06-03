import { NextResponse } from "next/server";
import { buildMentorshipPodReportData } from "@/lib/mentorship-pod-report";
import { buildEnrichedUserDisplayNames } from "@/lib/users-directory";
import { prisma } from "@/lib/prisma";
import { loadUserDisplayNames } from "@/lib/users-lookup";

export async function GET(
  _request: Request,
  context: { params: Promise<{ podId: string }> },
) {
  const { podId } = await context.params;
  if (!podId?.trim()) {
    return NextResponse.json({ error: "Missing pod id" }, { status: 400 });
  }

  try {
    const nameByUserId = await buildEnrichedUserDisplayNames(
      prisma,
      loadUserDisplayNames(),
    );
    const data = await buildMentorshipPodReportData(
      prisma,
      podId.trim(),
      nameByUserId,
    );

    if (!data) {
      return NextResponse.json({ error: "Pod not found" }, { status: 404 });
    }

    return NextResponse.json(data);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to build report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
