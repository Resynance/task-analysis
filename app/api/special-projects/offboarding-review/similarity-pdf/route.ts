import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildOffboardingSimilarityPdfInput,
  loadOffboardingSimilarityPdfReport,
  saveOffboardingSimilarityPdfReport,
} from "@/lib/offboarding-review-similarity-pdf-store";
import { runOffboardingSimilarityAnalysis } from "@/lib/offboarding-review-similarity";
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

    let report = loadOffboardingSimilarityPdfReport(input);
    if (!report) {
      const { result, snapshot } = await runOffboardingSimilarityAnalysis(prisma, {
        userId: input.userId,
      });
      if (snapshot.status === "failed") {
        return NextResponse.json(
          { error: snapshot.error ?? "Similarity check failed." },
          { status: snapshot.comparedTaskCount === 0 && !result ? 404 : 500 },
        );
      }
      if (!result) {
        return NextResponse.json(
          { error: "Similarity check did not return results." },
          { status: 404 },
        );
      }
      report = buildOffboardingSimilarityPdfInput({
        userId: input.userId,
        email: input.email,
        summary: snapshot,
        result,
      });
      await saveOffboardingSimilarityPdfReport(input, report);
    }

    return NextResponse.json({ report });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load similarity PDF report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
