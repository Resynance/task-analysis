import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { buildOffboardingUserCombinedReports } from "@/lib/offboarding-review-reports-combined";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const requestSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  displayName: z.string().trim().min(1).nullable().optional(),
  flagReason: z.string().trim().min(1).nullable().optional(),
  flaggedBy: z.string().trim().min(1).nullable().optional(),
  reviewerNotes: z.string().trim().min(1).nullable().optional(),
  seniorFlagDetails: z
    .array(
      z.object({
        reason: z.string().trim().min(1),
        flaggedBy: z.string().trim().min(1),
        reviewerNote: z.string().trim().min(1).nullable().optional(),
      }),
    )
    .optional(),
  flaggedTaskIds: z.array(z.string().trim().min(1)).optional(),
  relevantTaskIds: z.array(z.string().trim().min(1)).optional(),
});

async function handleCombinedReportsRequest(input: z.infer<typeof requestSchema>) {
  const cookie = await resolveFleetCookieForRequest();
  const result = await buildOffboardingUserCombinedReports(prisma, {
    userId: input.userId,
    email: input.email ?? null,
    displayName: input.displayName ?? null,
    flagReason: input.flagReason ?? null,
    flaggedBy: input.flaggedBy ?? null,
    reviewerNotes: input.reviewerNotes ?? null,
    seniorFlagDetails: input.seniorFlagDetails ?? [],
    flaggedTaskIds: input.flaggedTaskIds ?? [],
    relevantTaskIds: input.relevantTaskIds ?? input.flaggedTaskIds ?? [],
    cookie,
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(
    { report: result },
    {
      status: 200,
      headers: {
        "cache-control": "no-store",
        "x-report-count": String(result.included.length),
        "x-report-kinds": result.included.map((entry) => entry.kind).join(","),
      },
    },
  );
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
    return handleCombinedReportsRequest(parsed.data);
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
