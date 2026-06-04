import { NextResponse } from "next/server";
import { z } from "zod";
import { buildOffboardingUserCombinedReports } from "@/lib/offboarding-review-reports-combined";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const requestSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  displayName: z.string().trim().min(1).nullable().optional(),
  cookie: z.string().trim().optional(),
});

async function handleCombinedReportsRequest(input: z.infer<typeof requestSchema>) {
  const result = await buildOffboardingUserCombinedReports(prisma, {
    userId: input.userId,
    email: input.email ?? null,
    displayName: input.displayName ?? null,
    cookie: input.cookie ?? null,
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
    const message =
      error instanceof Error ? error.message : "Failed to build combined reports PDF.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
