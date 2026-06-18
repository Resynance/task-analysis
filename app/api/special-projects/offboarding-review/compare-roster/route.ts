import { NextResponse } from "next/server";
import { z } from "zod";
import { compareOffboardingRosterExport } from "@/lib/offboarding-review-roster-compare";
import { applyOffboardingRosterSync } from "@/lib/offboarding-review-roster-sync";
import type { OffboardingRosterSyncStatusPolicy } from "@/lib/offboarding-review-roster-sync-shared";

const postSchema = z.object({
  csvContent: z.string().min(1).max(5_000_000),
  roster: z.enum(["task_writers", "qa_feedback"]).optional(),
  apply: z.boolean().optional(),
  statusPolicy: z
    .enum(["fill_missing", "sheet_wins", "dashboard_wins"])
    .optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const roster = parsed.data.roster ?? "task_writers";
    if (roster === "task_writers") {
      return NextResponse.json(
        { error: "CSV roster compare is disabled for the task writers dashboard." },
        { status: 400 },
      );
    }

    const compare = compareOffboardingRosterExport({
      roster,
      exportCsvContent: parsed.data.csvContent,
    });

    if (!parsed.data.apply) {
      return NextResponse.json({ compare });
    }

    const statusPolicy = (parsed.data.statusPolicy ??
      "fill_missing") as OffboardingRosterSyncStatusPolicy;
    const planInput = {
      roster,
      sourceContent: parsed.data.csvContent,
      sourceKind: "uploaded_csv" as const,
      sourceLabel: "Uploaded CSV export",
      statusPolicy,
    };
    const plan = await applyOffboardingRosterSync(planInput);

    return NextResponse.json({ compare, plan });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to compare roster export";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
