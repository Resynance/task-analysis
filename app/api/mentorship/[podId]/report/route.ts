import { NextResponse } from "next/server";
import { buildMentorshipPodReportData } from "@/lib/mentorship-pod-report";
import { loadMentorshipNameByUserId } from "@/lib/mentorship-fleet-display-names";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  context: { params: Promise<{ podId: string }> },
) {
  const { podId } = await context.params;
  if (!podId?.trim()) {
    return NextResponse.json({ error: "Missing pod id" }, { status: 400 });
  }

  try {
    const pod = await prisma.mentorshipPod.findUnique({
      where: { id: podId.trim() },
      include: { members: { select: { userKey: true } } },
    });
    if (!pod) {
      return NextResponse.json({ error: "Pod not found" }, { status: 404 });
    }

    const nameByUserId = await loadMentorshipNameByUserId(prisma, {
      userKeys: pod.members.map((member) => member.userKey),
    });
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
