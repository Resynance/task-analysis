import { NextResponse } from "next/server";
import { z } from "zod";
import { importAiDetectionAuthorToOffboarding } from "@/lib/ai-detection-offboarding";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  authorUserId: z.string().trim().min(1).nullable().optional(),
  authorEmail: z.string().trim().email().nullable().optional(),
  authorLabel: z.string().trim().min(1),
  projectLabel: z.string().trim().min(1),
  envLabel: z.string().trim().min(1),
  windowDays: z.number().int().min(1),
  relevantTaskIds: z.array(z.string().trim().min(1)),
  highRiskCount: z.number().int().min(0).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const result = await importAiDetectionAuthorToOffboarding(prisma, {
      authorUserId: parsed.data.authorUserId ?? null,
      authorEmail: parsed.data.authorEmail ?? null,
      authorLabel: parsed.data.authorLabel,
      projectLabel: parsed.data.projectLabel,
      envLabel: parsed.data.envLabel,
      windowDays: parsed.data.windowDays,
      relevantTaskIds: parsed.data.relevantTaskIds,
      highRiskCount: parsed.data.highRiskCount ?? 0,
    });

    if (result.kind === "no_identity") {
      return NextResponse.json(
        { error: "Author has no Fleet id or email.", result },
        { status: 400 },
      );
    }
    if (result.kind === "not_in_users_json") {
      return NextResponse.json(
        {
          error: "Author not found in users.json — cannot add to offboarding review.",
          result,
        },
        { status: 404 },
      );
    }

    return NextResponse.json({ result });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to import author into offboarding review";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
