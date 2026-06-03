import { NextResponse } from "next/server";
import { ingestFeedbackFromFeedbackDirectory } from "@/lib/dataset/import-feedback-csv";
import { ingestPromptsFromPromptsDirectories } from "@/lib/dataset/import-prompts-json";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST() {
  let promptResult: Awaited<ReturnType<typeof ingestPromptsFromPromptsDirectories>> | null =
    null;
  let feedbackResult: Awaited<ReturnType<typeof ingestFeedbackFromFeedbackDirectory>> | null =
    null;
  const errors: string[] = [];

  try {
    promptResult = await ingestPromptsFromPromptsDirectories(prisma);
  } catch (e) {
    console.error(e);
    errors.push(
      e instanceof Error ? e.message : "Prompt ingest failed.",
    );
  }

  try {
    feedbackResult = await ingestFeedbackFromFeedbackDirectory(prisma);
  } catch (e) {
    console.error(e);
    errors.push(
      e instanceof Error ? e.message : "Feedback ingest failed.",
    );
  }

  if (!promptResult && !feedbackResult) {
    return NextResponse.json(
      {
        error: errors.join(" | ") || "Ingest failed — check JSON or CSV format.",
      },
      { status: 500 },
    );
  }

  const parts = [
    promptResult?.message,
    feedbackResult?.message,
    errors.length > 0 ? `Warnings: ${errors.join(" | ")}` : null,
  ].filter(Boolean);

  return NextResponse.json({
    message: parts.join(" | "),
    prompts: promptResult,
    feedback: feedbackResult,
    warnings: errors.length > 0 ? errors : undefined,
  });
}
