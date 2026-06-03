import { NextResponse } from "next/server";
import { z } from "zod";
import { ingestMissingOffboardingTasksForUsers } from "@/lib/offboarding-ingest-missing-tasks";
import { prisma } from "@/lib/prisma";

const userSchema = z.object({
  userId: z.string().trim().min(1),
  displayName: z.string().trim().nullable().optional(),
  email: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.includes("@") ? v.toLowerCase() : null)),
});

const bodySchema = z.object({
  cookie: z.string().trim().min(1),
  users: z.array(userSchema).min(1),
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

    const result = await ingestMissingOffboardingTasksForUsers(prisma, {
      cookie: parsed.data.cookie,
      users: parsed.data.users,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to bulk ingest missing Fleet tasks";
    const status = message.includes("not configured") ? 503 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
