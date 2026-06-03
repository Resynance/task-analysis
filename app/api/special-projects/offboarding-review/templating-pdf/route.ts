import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildOffboardingTemplatingPdfInput,
  loadOffboardingTemplatingPdfReportEnriched,
  saveOffboardingTemplatingPdfReport,
} from "@/lib/offboarding-review-templating-pdf-store";
import {
  buildOffboardingTemplatingSnapshot,
  runOffboardingTemplatingAnalysis,
} from "@/lib/offboarding-review-templating";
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

    let report = await loadOffboardingTemplatingPdfReportEnriched(prisma, input, {
      persist: true,
    });
    if (!report) {
      const { tasks, loadError } = await runOffboardingTemplatingAnalysis(prisma, {
        userId: input.userId,
      });
      if (loadError) {
        return NextResponse.json({ error: loadError }, { status: 500 });
      }
      if (tasks.length === 0) {
        return NextResponse.json(
          { error: "No production-lifecycle tasks found for this user." },
          { status: 404 },
        );
      }
      const summary = buildOffboardingTemplatingSnapshot(
        tasks,
        new Date().toISOString(),
        null,
      );
      report = buildOffboardingTemplatingPdfInput({
        tasks,
        summary,
      });
      await saveOffboardingTemplatingPdfReport(input, report);
    }

    return NextResponse.json({ report });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load templating PDF report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
