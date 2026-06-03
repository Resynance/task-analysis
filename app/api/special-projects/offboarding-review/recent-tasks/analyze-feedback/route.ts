import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeRecentTasksFeedbackFollowThrough } from "@/lib/offboarding-recent-tasks-feedback-analysis";
import {
  loadOffboardingRecentTasksFeedbackAnalysis,
  saveOffboardingRecentTasksFeedbackAnalysis,
} from "@/lib/offboarding-recent-tasks-feedback-analysis-store";
import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";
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

const taskSchema = z.object({
  id: z.string(),
  key: z.string().nullable(),
  taskLifecycleStatus: z.string().nullable(),
  taskModality: z.string().nullable(),
  createdAt: z.string().nullable(),
  envKey: z.string().nullable(),
  projectName: z.string().nullable(),
  projectKey: z.string().nullable(),
  currentVersionNo: z.number().nullable(),
  versionCount: z.number(),
  feedbackCount: z.number(),
  timeline: z.array(timelineEntrySchema),
});

const bodySchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  displayName: z.string().trim().min(1),
  tasks: z.array(taskSchema).min(1).max(10),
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

  const analysis = loadOffboardingRecentTasksFeedbackAnalysis({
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
    const result = await analyzeRecentTasksFeedbackFollowThrough({
      displayName: parsed.data.displayName,
      tasks: parsed.data.tasks as FleetRecentTaskSummary[],
      llmConfig,
    });
    await saveOffboardingRecentTasksFeedbackAnalysis(
      {
        userId: parsed.data.userId,
        email: parsed.data.email ?? null,
      },
      result,
    );
    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to analyze feedback follow-through";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
