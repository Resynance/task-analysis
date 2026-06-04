import { NextResponse } from "next/server";
import { z } from "zod";
import { upsertOffboardingReviewUserStatus } from "@/lib/offboarding-review-user-statuses";
import {
  isOffboardingReviewWorkflowStatus,
  offboardingReviewWorkflowStatusLabel,
} from "@/lib/offboarding-review-workflow-status";

const bodySchema = z.object({
  userId: z.string().trim().nullable().optional(),
  email: z.string().trim().nullable().optional(),
  rowId: z.string().trim().min(1),
  status: z.string().trim().min(1),
  roster: z.enum(["task_writers", "qa_feedback"]).optional(),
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

    if (!isOffboardingReviewWorkflowStatus(parsed.data.status)) {
      return NextResponse.json({ error: "Invalid workflow status." }, { status: 400 });
    }

    const email =
      parsed.data.email && parsed.data.email.includes("@")
        ? parsed.data.email.toLowerCase()
        : null;

    const { userKey, record } = await upsertOffboardingReviewUserStatus({
      roster: parsed.data.roster ?? "task_writers",
      userId: parsed.data.userId ?? null,
      csvEmail: email,
      rowId: parsed.data.rowId,
      status: parsed.data.status,
    });

    return NextResponse.json({
      userKey,
      status: record.status,
      label: offboardingReviewWorkflowStatusLabel(record.status),
      monitoringStartedAtIso: record.monitoringStartedAtIso,
      recheckAtIso: record.recheckAtIso,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update user status";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
