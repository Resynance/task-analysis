import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import {
  resolveOffboardingAuthenticityPdfReportForExport,
} from "@/lib/offboarding-review-authenticity-pdf-export";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const requestSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  relevantTaskIds: z.array(z.string().trim().min(1)).optional(),
});

async function loadAuthenticityPdfReport(input: {
  userId: string;
  email: string | null;
  cookie: string;
  relevantTaskIds?: string[];
}) {
  const report = await resolveOffboardingAuthenticityPdfReportForExport(prisma, {
    userId: input.userId,
    email: input.email,
    cookie: input.cookie,
    relevantTaskIds: input.relevantTaskIds,
  });
  if (!report) {
    return NextResponse.json(
      {
        error:
          "No authenticity report found for this user. Run Generate all reports first.",
      },
      { status: 404 },
    );
  }
  return report;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const parsed = requestSchema.safeParse({
      userId: searchParams.get("userId"),
      email: searchParams.get("email"),
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid query.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const cookie = await resolveFleetCookieForRequest();
    const result = await loadAuthenticityPdfReport({
      userId: parsed.data.userId,
      email: parsed.data.email ?? null,
      cookie,
      relevantTaskIds: parsed.data.relevantTaskIds,
    });

    if (result instanceof NextResponse) return result;
    return NextResponse.json({ report: result });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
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
    const result = await loadAuthenticityPdfReport({
      userId: parsed.data.userId,
      email: parsed.data.email ?? null,
      cookie,
      relevantTaskIds: parsed.data.relevantTaskIds,
    });

    if (result instanceof NextResponse) return result;
    return NextResponse.json({ report: result });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
