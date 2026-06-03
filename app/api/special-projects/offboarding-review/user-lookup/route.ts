import { NextResponse } from "next/server";
import { z } from "zod";
import { searchOffboardingReviewUsers } from "@/lib/offboarding-review";

const querySchema = z.object({
  q: z.string().trim().min(1),
});

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const parsed = querySchema.safeParse({ q: searchParams.get("q") });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Query parameter q is required.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const matches = searchOffboardingReviewUsers(parsed.data.q);
  return NextResponse.json({ matches });
}
