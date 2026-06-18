import { NextResponse } from "next/server";
import { z } from "zod";
import { fleetSessionErrorJson } from "@/lib/fleet-session-api";
import {
  resumeOffboardingInvestigateRun,
  resumeStuckOffboardingInvestigateRuns,
} from "@/lib/offboarding-review-investigate-run";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  runId: z.string().trim().min(1).optional(),
});

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as unknown;
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    if (parsed.data.runId) {
      const run = await resumeOffboardingInvestigateRun(prisma, parsed.data.runId);
      if (!run) {
        return NextResponse.json({ error: "Investigate run not found." }, { status: 404 });
      }
      return NextResponse.json({ run, resumedRunIds: [run.runId] });
    }

    const { resumedRunIds } = await resumeStuckOffboardingInvestigateRuns(prisma);
    return NextResponse.json({ resumedRunIds });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
