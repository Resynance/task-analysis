import { NextResponse } from "next/server";
import { z } from "zod";
import { loadCoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-slack-engagement-store";
import { runCoreTeamApplicantSlackEngagementInsight } from "@/lib/core-team-applications-slack-engagement-run";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 120;

const querySchema = z.object({
  userId: z.string().trim().min(1),
});

const bodySchema = z.object({
  userId: z.string().trim().min(1),
  additionalContext: z.string().max(8000).optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    userId: url.searchParams.get("userId"),
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Query parameter userId is required.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const analysis = loadCoreTeamApplicantSlackEngagementAnalysis(parsed.data.userId);
  return NextResponse.json({ analysis });
}

export async function POST(req: Request) {
  let body: z.infer<typeof bodySchema>;
  try {
    const json = (await req.json()) as unknown;
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }
    body = parsed.data;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  try {
    const result = await runCoreTeamApplicantSlackEngagementInsight(prisma, body.userId, {
      additionalContext: body.additionalContext,
    });
    return NextResponse.json({
      analysis: result.analysis,
      applicant: result.applicant,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Slack engagement analysis failed.";
    const status = message.includes("not found") ? 404 : 500;
    console.error("[core-team-applications/slack-engagement]", error);
    return NextResponse.json({ error: message }, { status });
  }
}
