import { NextResponse } from "next/server";
import { z } from "zod";
import { OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS } from "@/lib/offboarding-review";
import {
  buildAuthenticityPdfInputFromPangramAnalysis,
  isOffboardingAuthenticityPdfInput,
  loadOffboardingAuthenticityPdfReportEnriched,
  saveOffboardingAuthenticityPdfReport,
} from "@/lib/offboarding-review-authenticity-pdf";
import { analyzeOffboardingAuthenticityWithPangram } from "@/lib/offboarding-review-pangram-authenticity";
import { prisma } from "@/lib/prisma";

const querySchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
});

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const parsed = querySchema.safeParse({
      userId: searchParams.get("userId"),
      email: searchParams.get("email"),
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid query.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const input = {
      userId: parsed.data.userId,
      email: parsed.data.email ?? null,
    };

    let report = await loadOffboardingAuthenticityPdfReportEnriched(prisma, input, {
      persist: true,
    });
    if (!report || !isOffboardingAuthenticityPdfInput(report)) {
      const analysis = await analyzeOffboardingAuthenticityWithPangram(prisma, {
        userId: input.userId,
        maxTasks: OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS,
      });
      if (analysis.loadError) {
        return NextResponse.json({ error: analysis.loadError }, { status: 500 });
      }
      if (analysis.pangramError) {
        return NextResponse.json({ error: analysis.pangramError }, { status: 500 });
      }
      if (analysis.tasks.length === 0) {
        return NextResponse.json(
          { error: "No production-lifecycle tasks found for this user." },
          { status: 404 },
        );
      }
      report = buildAuthenticityPdfInputFromPangramAnalysis(analysis);
      await saveOffboardingAuthenticityPdfReport(input, report);
    }

    return NextResponse.json({ report });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load authenticity PDF report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
