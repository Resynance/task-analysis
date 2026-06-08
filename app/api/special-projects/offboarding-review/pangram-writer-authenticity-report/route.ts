import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getOffboardingPangramWriterAuthenticityJob,
  startOffboardingPangramWriterAuthenticityJob,
} from "@/lib/offboarding-review-pangram-writer-authenticity-job";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  relevantTaskIds: z.array(z.string().trim().min(1)).optional(),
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

  const job = getOffboardingPangramWriterAuthenticityJob(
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
    const job = startOffboardingPangramWriterAuthenticityJob(prisma, {
      userId: parsed.data.userId,
      email: parsed.data.email ?? null,
      relevantTaskIds: parsed.data.relevantTaskIds,
    });
    return NextResponse.json({ job }, { status: 202 });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to start Pangram writer authenticity report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
