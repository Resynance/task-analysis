import { NextResponse } from "next/server";
import { z } from "zod";
import { fleetSessionErrorJson } from "@/lib/fleet-session-api";
import {
  ensureStuckOffboardingInvestigateRunsResumed,
  getOffboardingInvestigateRun,
  startOffboardingInvestigateRun,
} from "@/lib/offboarding-review-investigate-run";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const postSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  displayName: z.string().trim().min(1).optional(),
  relevantTaskIds: z.array(z.string().trim().min(1)).optional(),
  roster: z.enum(["task_writers", "qa_feedback"]).optional(),
  notes: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  conclusion: z.string().nullable().optional(),
});

const getSchema = z.object({
  runId: z.string().trim().min(1).optional(),
  userId: z.string().trim().min(1).optional(),
  email: z.string().trim().email().nullable().optional(),
});

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const parsed = getSchema.safeParse({
    runId: searchParams.get("runId") ?? undefined,
    userId: searchParams.get("userId") ?? undefined,
    email: searchParams.get("email"),
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query.", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  if (!parsed.data.runId && !parsed.data.userId) {
    return NextResponse.json({ error: "Provide runId or userId." }, { status: 400 });
  }

  const run = await getOffboardingInvestigateRun(prisma, {
    runId: parsed.data.runId ?? null,
    userId: parsed.data.userId ?? null,
    email: parsed.data.email ?? null,
  });
  if (!run) {
    return NextResponse.json({ error: "Investigate run not found." }, { status: 404 });
  }
  return NextResponse.json({ run });
}

export async function POST(req: Request) {
  try {
    await ensureStuckOffboardingInvestigateRunsResumed(prisma);
    const body = await req.json();
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const run = await startOffboardingInvestigateRun(prisma, parsed.data);
    return NextResponse.json({ run }, { status: 202 });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
