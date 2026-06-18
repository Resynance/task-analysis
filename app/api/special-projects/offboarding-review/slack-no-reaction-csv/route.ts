import { NextResponse } from "next/server";
import { z } from "zod";
import { buildOffboardingSlackNoReactionCsv } from "@/lib/offboarding-review-slack-no-reaction-csv";
import { offboardingSlackNoReactionCsvFilename } from "@/lib/offboarding-review-slack-no-reaction-csv";
import { runOffboardingSlackNoReactionReport } from "@/lib/offboarding-review-slack-no-reaction-report";
import { OFFBOARDING_REVIEW_WORKFLOW_STATUSES } from "@/lib/offboarding-review-workflow-status";

export const runtime = "nodejs";
export const maxDuration = 300;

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
  refreshArchive: z.boolean().optional(),
  format: z.enum(["json", "csv"]).optional(),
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

    const result = await runOffboardingSlackNoReactionReport({
      dashboardUsers: (parsed.data.users ?? []).map((row) => ({
        id: row.id,
        userId: row.userId ?? null,
        matchedDisplayName: row.matchedDisplayName ?? null,
        csvName: row.csvName ?? null,
        csvEmail: row.csvEmail ?? null,
        workflowStatus: row.workflowStatus,
      })),
      refreshArchive: parsed.data.refreshArchive ?? true,
    });

    if (parsed.data.format === "json") {
      return NextResponse.json(result);
    }

    const csv = buildOffboardingSlackNoReactionCsv({
      generatedAtIso: result.generatedAtIso,
      rows: result.rows,
    });

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${offboardingSlackNoReactionCsvFilename(result.generatedAtIso)}"`,
        "Cache-Control": "no-store",
        "X-Report-Generated-At": result.generatedAtIso,
        "X-No-Reaction-Thread-Count": String(result.noReactionThreadCount),
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to export offboarding no-reaction Slack threads CSV.";
    console.error("[offboarding-review/slack-no-reaction-csv]", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
