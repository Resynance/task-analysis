import { NextResponse } from "next/server";
import { z } from "zod";
import { runPodCoachingInsightGeneration } from "@/lib/mentorship-pod-coaching-run";
import {
  buildMentorshipPodCoachingSavedPayload,
  parseMentorshipPodCoachingSavedPayload,
} from "@/lib/mentorship-pod-coaching-saved";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_ADDITIONAL_CONTEXT = 8000;

const bodySchema = z.object({
  additionalContext: z.string().max(MAX_ADDITIONAL_CONTEXT).optional(),
});

/** GET: latest saved pod coaching for `podId`. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ podId: string }> },
) {
  const { podId } = await context.params;
  const row = await prisma.mentorshipPodCoachingInsight.findUnique({
    where: { podId },
  });
  if (!row) {
    return NextResponse.json({ saved: null });
  }

  const payload = parseMentorshipPodCoachingSavedPayload(row.reportJson);
  if (!payload) {
    return NextResponse.json({ saved: null });
  }

  return NextResponse.json({
    saved: {
      coaching: payload.result,
      savedAt: payload.savedAt,
      podName: payload.podName,
      additionalContextPresent: payload.additionalContextPresent,
      rowUpdatedAt: row.updatedAt.toISOString(),
    },
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ podId: string }> },
) {
  const { podId } = await context.params;

  let additionalContext: string | undefined;
  try {
    const rawBody = await request.text();
    if (rawBody.trim()) {
      const json = JSON.parse(rawBody) as unknown;
      const parsed = bodySchema.parse(json);
      additionalContext = parsed.additionalContext;
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 },
    );
  }

  try {
    const result = await runPodCoachingInsightGeneration(prisma, podId, {
      additionalContext,
    });

    const row = await prisma.mentorshipPodCoachingInsight.findUnique({
      where: { podId },
    });
    const payload = row
      ? parseMentorshipPodCoachingSavedPayload(row.reportJson)
      : null;

    return NextResponse.json({
      coaching: result,
      savedAt: payload?.savedAt ?? new Date().toISOString(),
      podName: payload?.podName ?? "",
      additionalContextPresent: payload?.additionalContextPresent ?? false,
    });
  } catch (e) {
    const msg =
      e instanceof Error ? e.message : "Pod coaching analysis failed unexpectedly.";
    console.error("[mentorship/pods/coaching] LLM step", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
