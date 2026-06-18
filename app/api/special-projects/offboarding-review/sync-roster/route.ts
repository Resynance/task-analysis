import { NextResponse } from "next/server";
import { z } from "zod";
import {
  describeOffboardingRosterSyncSources,
  loadOffboardingRosterSourceContent,
} from "@/lib/offboarding-review-roster-source";
import type { OffboardingRosterSyncStatusPolicy } from "@/lib/offboarding-review-roster-sync-shared";
import {
  applyOffboardingRosterSync,
  planOffboardingRosterSync,
} from "@/lib/offboarding-review-roster-sync";

const postSchema = z.object({
  apply: z.boolean().optional(),
  source: z
    .enum(["local_csv", "published_sheet_url", "google_sheets_api", "uploaded_csv"])
    .optional(),
  statusPolicy: z
    .enum(["fill_missing", "sheet_wins", "dashboard_wins"])
    .optional(),
  roster: z.enum(["task_writers", "qa_feedback"]).optional(),
  csvContent: z.string().max(5_000_000).optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const rosterParam = url.searchParams.get("roster");
  const roster =
    rosterParam === "qa_feedback" ? "qa_feedback" : "task_writers";

  const configured = describeOffboardingRosterSyncSources(roster);
  return NextResponse.json({
    roster,
    configured,
    hint:
      "Private sheets need GOOGLE_SERVICE_ACCOUNT_JSON (share the sheet with that email) plus GOOGLE_SHEET_ID. Browser Google login is not used. Alternatively upload a CSV export or use a Publish-to-web CSV URL.",
  });
}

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
        { error: "CSV roster sync is disabled for the task writers dashboard." },
        { status: 400 },
      );
    }

    const statusPolicy = (parsed.data.statusPolicy ??
      "fill_missing") as OffboardingRosterSyncStatusPolicy;
    const configured = describeOffboardingRosterSyncSources(roster);

    if (parsed.data.csvContent?.trim()) {
      const source = await loadOffboardingRosterSourceContent({
        roster,
        csvContent: parsed.data.csvContent,
      });
      const planInput = {
        roster,
        sourceContent: source.content,
        sourceKind: source.sourceKind,
        sourceLabel: source.sourceLabel,
        statusPolicy,
      };
      const plan = parsed.data.apply
        ? await applyOffboardingRosterSync(planInput)
        : planOffboardingRosterSync(planInput);
      return NextResponse.json({ plan });
    }

    const sourceKind = parsed.data.source ?? configured.preferredSource ?? "local_csv";

    if (
      sourceKind === "google_sheets_api" &&
      (!configured.googleSheetsApiConfigured || !configured.googleSheetId)
    ) {
      return NextResponse.json(
        {
          error:
            "Google Sheets API is not fully configured. Set GOOGLE_SERVICE_ACCOUNT_JSON and TASK_ANALYSIS_OFFBOARDING_REVIEW_GOOGLE_SHEET_ID (or a SHEET_URL with the spreadsheet id).",
        },
        { status: 400 },
      );
    }

    if (
      sourceKind === "published_sheet_url" &&
      !configured.publishedSheetUrl &&
      !configured.googleSheetId
    ) {
      return NextResponse.json(
        {
          error:
            "No sheet URL or id configured. Set TASK_ANALYSIS_OFFBOARDING_REVIEW_SHEET_URL or GOOGLE_SHEET_ID, or upload a CSV export.",
        },
        { status: 400 },
      );
    }

    const source = await loadOffboardingRosterSourceContent({
      roster,
      sourceKind,
    });

    const planInput = {
      roster,
      sourceContent: source.content,
      sourceKind: source.sourceKind,
      sourceLabel: source.sourceLabel,
      statusPolicy,
    };

    const plan = parsed.data.apply
      ? await applyOffboardingRosterSync(planInput)
      : planOffboardingRosterSync(planInput);

    return NextResponse.json({ plan });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to sync offboarding roster";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
