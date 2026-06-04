import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addOffboardingReviewUser,
  addOffboardingReviewUserByFleetProfileUrl,
  addOffboardingReviewUserByQuery,
} from "@/lib/offboarding-review";
import { prisma } from "@/lib/prisma";

const rosterSchema = z.enum(["task_writers", "qa_feedback"]);

const bodySchema = z
  .object({
    query: z.string().trim().min(1).optional(),
    userId: z.string().trim().min(1).optional(),
    profileUrl: z.string().trim().min(1).optional(),
    cookie: z.string().trim().min(1).optional(),
    notes: z.string().trim().nullable().optional(),
    roster: rosterSchema.optional(),
  })
  .refine((value) => Boolean(value.query || value.userId || value.profileUrl), {
    message: "Provide query (name or email), userId, or profileUrl.",
  })
  .refine(
    (value) =>
      [value.query, value.userId, value.profileUrl].filter(Boolean).length === 1,
    { message: "Provide exactly one of query, userId, or profileUrl." },
  )
  .refine((value) => !value.profileUrl || Boolean(value.cookie?.trim()), {
    message: "Fleet session cookie is required when adding by profileUrl.",
    path: ["cookie"],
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

    const roster = parsed.data.roster ?? "task_writers";

    if (parsed.data.profileUrl) {
      if (roster !== "task_writers") {
        return NextResponse.json(
          { error: "Fleet profile URL add is only supported on the task writers roster." },
          { status: 400 },
        );
      }
      const result = await addOffboardingReviewUserByFleetProfileUrl(
        prisma,
        parsed.data.profileUrl,
        {
          cookie: parsed.data.cookie!,
          roster,
        },
      );
      return NextResponse.json({
        person: result.person,
        alreadyOnDashboard: result.alreadyOnDashboard,
      });
    }

    if (parsed.data.userId) {
      const result = await addOffboardingReviewUser(prisma, {
        userId: parsed.data.userId,
        notes: parsed.data.notes ?? null,
        roster,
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
      roster,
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
