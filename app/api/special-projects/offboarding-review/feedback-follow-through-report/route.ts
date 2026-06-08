import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { loadOffboardingRecentTasksFeedbackAnalysis } from "@/lib/offboarding-recent-tasks-feedback-analysis-store";
import {
  getOffboardingFeedbackFollowThroughJob,
  startOffboardingFeedbackFollowThroughJob,
} from "@/lib/offboarding-review-feedback-follow-through-job";
import { offboardingFeedbackFollowThroughSnapshotFromAnalysis } from "@/lib/offboarding-review-feedback-follow-through-snapshot";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  displayName: z.string().trim().min(1).optional(),
  relevantTaskIds: z.array(z.string().trim().min(1)).optional(),
});

function snapshotForUser(input: { userId: string; email: string | null }) {
  const analysis = loadOffboardingRecentTasksFeedbackAnalysis(input);
  return offboardingFeedbackFollowThroughSnapshotFromAnalysis(analysis);
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const parsed = requestSchema.safeParse({
    userId: searchParams.get("userId"),
    email: searchParams.get("email"),
    displayName: searchParams.get("displayName") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const lookup = {
    userId: parsed.data.userId,
    email: parsed.data.email ?? null,
  };
  const job = getOffboardingFeedbackFollowThroughJob(lookup.userId, lookup.email);
  const snapshot = snapshotForUser(lookup);
  return NextResponse.json({ job, snapshot });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }
    const cookie = await resolveFleetCookieForRequest();
    const displayName =
      parsed.data.displayName?.trim() ||
      parsed.data.email?.trim() ||
      parsed.data.userId;
    const job = startOffboardingFeedbackFollowThroughJob(prisma, {
      userId: parsed.data.userId,
      email: parsed.data.email ?? null,
      cookie,
      displayName,
      relevantTaskIds: parsed.data.relevantTaskIds,
    });
    return NextResponse.json({ job }, { status: 202 });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
