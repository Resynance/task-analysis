import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getOffboardingAuthenticityJob,
  startOffboardingAuthenticityJob,
} from "@/lib/offboarding-review-authenticity-job";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  cookie: z.string().trim().optional(),
});

export async function GET(req: Request) {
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

  const job = getOffboardingAuthenticityJob(
    parsed.data.userId,
    parsed.data.email ?? null,
  );
  return NextResponse.json({ job });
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
    const job = startOffboardingAuthenticityJob(prisma, {
      userId: parsed.data.userId,
      email: parsed.data.email ?? null,
      cookie: parsed.data.cookie ?? null,
    });
    return NextResponse.json({ job }, { status: 202 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to start authenticity report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
