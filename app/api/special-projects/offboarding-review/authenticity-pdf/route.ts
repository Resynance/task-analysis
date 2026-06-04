import { NextResponse } from "next/server";
import { z } from "zod";
import { OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS } from "@/lib/offboarding-review-shared";
import { analyzeOffboardingAuthenticityExtended } from "@/lib/offboarding-review-pangram-authenticity";
import {
  buildAuthenticityPdfInputFromPangramAnalysis,
  isOffboardingAuthenticityPdfInput,
  loadOffboardingAuthenticityPdfReportEnriched,
  saveOffboardingAuthenticityPdfReport,
} from "@/lib/offboarding-review-authenticity-pdf";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  /** Fleet session cookie — POST body only (never query string; cookies are too large for URLs). */
  cookie: z.string().trim().optional(),
});

async function loadAuthenticityPdfReport(input: {
  userId: string;
  email: string | null;
  cookie?: string | null;
}) {
  const lookup = { userId: input.userId, email: input.email };

  let report = await loadOffboardingAuthenticityPdfReportEnriched(prisma, lookup, {
    persist: true,
  });
  if (report && isOffboardingAuthenticityPdfInput(report)) {
    return report;
  }

  const analysis = await analyzeOffboardingAuthenticityExtended(prisma, {
    userId: input.userId,
    cookie: input.cookie ?? null,
    maxTasks: OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS,
  });

  if (analysis.loadError) {
    return NextResponse.json({ error: analysis.loadError }, { status: 500 });
  }
  if (analysis.llmError) {
    return NextResponse.json({ error: analysis.llmError }, { status: 500 });
  }
  if (analysis.tasks.length === 0) {
    return NextResponse.json(
      {
        error:
          "No QA-reviewed tasks with prompt text found for this user. Run Get My Tasks first.",
      },
      { status: 404 },
    );
  }

  report = buildAuthenticityPdfInputFromPangramAnalysis(analysis, undefined, "extended");
  await saveOffboardingAuthenticityPdfReport(lookup, report);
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

    const result = await loadAuthenticityPdfReport({
      userId: parsed.data.userId,
      email: parsed.data.email ?? null,
    });

    if (result instanceof NextResponse) return result;
    return NextResponse.json({ report: result });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load authenticity PDF report";
    return NextResponse.json({ error: message }, { status: 500 });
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

    const result = await loadAuthenticityPdfReport({
      userId: parsed.data.userId,
      email: parsed.data.email ?? null,
      cookie: parsed.data.cookie ?? null,
    });

    if (result instanceof NextResponse) return result;
    return NextResponse.json({ report: result });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load authenticity PDF report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
