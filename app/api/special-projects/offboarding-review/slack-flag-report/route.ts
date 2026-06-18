import { NextResponse } from "next/server";
import { z } from "zod";
import { buildOffboardingSlackFlagReportHtml } from "@/lib/offboarding-review-slack-flag-report-pdf";
import { runOffboardingSlackFlagReport } from "@/lib/offboarding-review-slack-flag-report";

export const runtime = "nodejs";
export const maxDuration = 300;

import { OFFBOARDING_REVIEW_WORKFLOW_STATUSES } from "@/lib/offboarding-review-workflow-status";

const userSchema = z.object({
  id: z.string().trim().min(1),
  userId: z.string().trim().nullable().optional(),
  matchedDisplayName: z.string().trim().nullable().optional(),
  csvName: z.string().trim().nullable().optional(),
  csvEmail: z.string().trim().email().nullable().optional(),
  workflowStatus: z.enum(OFFBOARDING_REVIEW_WORKFLOW_STATUSES).optional(),
});

const bodySchema = z.object({
  users: z.array(userSchema).optional(),
  roster: z.enum(["task_writers", "qa_feedback"]).optional(),
  refreshArchive: z.boolean().optional(),
  format: z.enum(["json", "html"]).optional(),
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

    const { report, snapshotsByDashboardRowId, statusUpdatesByDashboardRowId } =
      await runOffboardingSlackFlagReport({
        dashboardUsers: (parsed.data.users ?? []).map((row) => ({
          id: row.id,
          userId: row.userId ?? null,
          matchedDisplayName: row.matchedDisplayName ?? null,
          csvName: row.csvName ?? null,
          csvEmail: row.csvEmail ?? null,
          workflowStatus: row.workflowStatus,
        })),
        roster: parsed.data.roster,
        refreshArchive: parsed.data.refreshArchive ?? true,
      });

    if (parsed.data.format === "html") {
      const html = buildOffboardingSlackFlagReportHtml(report);
      return new NextResponse(html, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    return NextResponse.json({
      report,
      snapshotsByDashboardRowId,
      statusUpdatesByDashboardRowId,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to run offboarding Slack flag report.";
    console.error("[offboarding-review/slack-flag-report]", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
