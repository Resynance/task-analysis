import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeQaFeedbackConflicts } from "@/lib/offboarding-qa-feedback-conflicts-analysis";
import { buildEmptyQaFeedbackConflictsAnalysis } from "@/lib/offboarding-qa-feedback-conflicts-snapshot";
import type { QaFeedbackConflictCase } from "@/lib/offboarding-qa-feedback-conflicts-types";
import { QA_FEEDBACK_CONFLICTS_LIMIT } from "@/lib/offboarding-qa-feedback-conflicts-types";
import {
  loadOffboardingQaFeedbackConflictsAnalysis,
  saveOffboardingQaFeedbackConflictsAnalysis,
} from "@/lib/offboarding-qa-feedback-conflicts-store";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";
import { prisma } from "@/lib/prisma";

const timelineEntrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("version"),
    versionId: z.string(),
    versionNo: z.number().nullable(),
    createdAt: z.string().nullable(),
    envKey: z.string().nullable(),
    prompt: z.string().nullable(),
    metadata: z.unknown().optional(),
  }),
  z.object({
    kind: z.literal("feedback"),
    id: z.number(),
    createdAt: z.string().nullable(),
    feedbackContent: z.string().nullable(),
    isPositive: z.boolean(),
    isAdmin: z.boolean(),
    isSystem: z.boolean(),
    createdBy: z.string().nullable(),
    rejectionReasonLabel: z.string().nullable(),
    promptQualityRating: z.string().nullable(),
  }),
]);

const laterFeedbackSchema = z.object({
  feedbackId: z.number(),
  createdAt: z.string().nullable(),
  createdBy: z.string().nullable(),
  reviewerDisplayName: z.string().nullable(),
  isPositive: z.boolean(),
  isAdmin: z.boolean(),
  isSystem: z.boolean(),
  feedbackContent: z.string().nullable(),
  rejectionReasonLabel: z.string().nullable(),
  promptQualityRating: z.string().nullable(),
});

const caseSchema = z.object({
  taskId: z.string(),
  taskKey: z.string(),
  taskLifecycleStatus: z.string().nullable(),
  projectName: z.string().nullable(),
  subjectFeedbackId: z.number(),
  subjectCreatedAt: z.string().nullable(),
  subjectIsPositive: z.boolean(),
  subjectFeedbackContent: z.string().nullable(),
  subjectRejectionReasonLabel: z.string().nullable(),
  subjectPromptQualityRating: z.string().nullable(),
  laterFeedback: z.array(laterFeedbackSchema),
  hasLaterFeedback: z.boolean(),
  timeline: z.array(timelineEntrySchema),
});

const bodySchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  displayName: z.string().trim().min(1),
  cases: z.array(caseSchema).max(QA_FEEDBACK_CONFLICTS_LIMIT),
});

const querySchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    userId: url.searchParams.get("userId") ?? "",
    email: url.searchParams.get("email") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "userId is required." }, { status: 400 });
  }

  const analysis = loadOffboardingQaFeedbackConflictsAnalysis({
    userId: parsed.data.userId,
    email: parsed.data.email ?? null,
  });

  return NextResponse.json({ analysis });
}

export async function POST(req: Request) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  let llmConfig;
  try {
    llmConfig = await resolveLlmConfig(prisma);
    assertLlmConfigured(llmConfig);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "LLM not configured" },
      { status: 400 },
    );
  }

  try {
    if (parsed.data.cases.length === 0) {
      const result = buildEmptyQaFeedbackConflictsAnalysis();
      await saveOffboardingQaFeedbackConflictsAnalysis(
        {
          userId: parsed.data.userId,
          email: parsed.data.email ?? null,
        },
        result,
      );
      return NextResponse.json(result);
    }

    const result = await analyzeQaFeedbackConflicts({
      reviewerDisplayName: parsed.data.displayName,
      cases: parsed.data.cases as QaFeedbackConflictCase[],
      llmConfig,
    });
    await saveOffboardingQaFeedbackConflictsAnalysis(
      {
        userId: parsed.data.userId,
        email: parsed.data.email ?? null,
      },
      result,
    );
    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to analyze QA feedback conflicts";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
