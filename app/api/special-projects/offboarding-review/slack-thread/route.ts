import { NextResponse } from "next/server";
import { z } from "zod";
import {
  lookupAndSaveOffboardingSlackThreadForUser,
  lookupAndSaveOffboardingSlackThreadsForUsers,
} from "@/lib/offboarding-review-slack-lookup";

export const runtime = "nodejs";

const userSchema = z
  .object({
    userId: z.string().trim().min(1).nullable().optional(),
    email: z.string().trim().email().nullable().optional(),
    matchedDisplayName: z.string().trim().nullable().optional(),
    csvName: z.string().trim().nullable().optional(),
    csvEmail: z.string().trim().email().nullable().optional(),
  })
  .refine(
    (data) =>
      Boolean(
        data.matchedDisplayName?.trim() ||
          data.csvName?.trim() ||
          data.csvEmail?.trim() ||
          data.email?.trim(),
      ),
    { message: "At least one name or email is required to search Slack." },
  );

const requestSchema = z.union([
  userSchema,
  z.object({
    mode: z.literal("all"),
    users: z.array(userSchema).min(1),
  }),
]);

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

    if (!("mode" in parsed.data)) {
      const user = parsed.data;
      const snapshot = await lookupAndSaveOffboardingSlackThreadForUser({
        userId: user.userId ?? null,
        email: user.email ?? user.csvEmail ?? null,
        matchedDisplayName: user.matchedDisplayName ?? null,
        csvName: user.csvName ?? null,
        csvEmail: user.csvEmail ?? user.email ?? null,
      });
      return NextResponse.json({ snapshot });
    }

    const snapshots = await lookupAndSaveOffboardingSlackThreadsForUsers(
      parsed.data.users.map((user) => ({
        userId: user.userId ?? null,
        email: user.email ?? user.csvEmail ?? null,
        matchedDisplayName: user.matchedDisplayName ?? null,
        csvName: user.csvName ?? null,
        csvEmail: user.csvEmail ?? user.email ?? null,
      })),
    );
    return NextResponse.json({ snapshots });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to search Slack threads";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
