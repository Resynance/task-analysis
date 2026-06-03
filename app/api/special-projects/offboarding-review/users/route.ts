import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addOffboardingReviewUser,
  addOffboardingReviewUserByQuery,
} from "@/lib/offboarding-review";
import { prisma } from "@/lib/prisma";

const bodySchema = z
  .object({
    query: z.string().trim().min(1).optional(),
    userId: z.string().trim().min(1).optional(),
    notes: z.string().trim().nullable().optional(),
  })
  .refine((value) => Boolean(value.query || value.userId), {
    message: "Provide query (name or email) or userId.",
  });

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    if (parsed.data.userId) {
      const result = await addOffboardingReviewUser(prisma, {
        userId: parsed.data.userId,
        notes: parsed.data.notes ?? null,
      });
      return NextResponse.json({
        person: result.person,
        alreadyOnDashboard: result.alreadyOnDashboard,
      });
    }

    const outcome = await addOffboardingReviewUserByQuery(
      prisma,
      parsed.data.query!,
      parsed.data.notes ?? null,
    );

    if (outcome.kind === "not_found") {
      return NextResponse.json(
        { error: "No user found matching that name or email in users.json." },
        { status: 404 },
      );
    }
    if (outcome.kind === "ambiguous") {
      return NextResponse.json(
        {
          error: "Multiple users match — pick one from the list.",
          matches: outcome.matches,
        },
        { status: 409 },
      );
    }

    return NextResponse.json({
      person: outcome.person,
      alreadyOnDashboard: outcome.alreadyOnDashboard,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to add user";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
