import { NextResponse } from "next/server";
import { z } from "zod";
import { loadOffboardingResultSnapshotForUser } from "@/lib/offboarding-review";

const querySchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
});

export async function GET(req: Request) {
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

  const snapshot = loadOffboardingResultSnapshotForUser({
    userId: parsed.data.userId,
    email: parsed.data.email ?? null,
  });
  return NextResponse.json({ snapshot });
}
