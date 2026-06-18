import { NextResponse } from "next/server";
import { z } from "zod";
import { loadCoreTeamSlackAnalysisEngagementAnalysis } from "@/lib/core-team-slack-analysis-engagement-store";
import { runCoreTeamSlackAnalysisUserEngagementInsight } from "@/lib/core-team-slack-analysis-engagement-run";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 120;

const querySchema = z.object({
  slackUserId: z.string().trim().min(1),
});

const bodySchema = z.object({
  slackUserId: z.string().trim().min(1),
  displayName: z.string().trim().max(200).optional(),
  additionalContext: z.string().max(8000).optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    slackUserId: url.searchParams.get("slackUserId"),
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Query parameter slackUserId is required.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const analysis = loadCoreTeamSlackAnalysisEngagementAnalysis(parsed.data.slackUserId);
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
    const result = await runCoreTeamSlackAnalysisUserEngagementInsight(
      prisma,
      body.slackUserId,
      {
        displayName: body.displayName,
        additionalContext: body.additionalContext,
      },
    );
    return NextResponse.json({ analysis: result.analysis });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Slack engagement analysis failed.";
    console.error("[core-team-applications/slack-analysis/slack-engagement]", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
