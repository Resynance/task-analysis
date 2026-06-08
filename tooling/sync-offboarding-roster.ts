#!/usr/bin/env npx tsx
/**
 * Sync offboarding task-writer roster from a Google Sheet export (CSV) into local files.
 *
 * Sources (first match wins unless overridden):
 *   1. --csv /path/to/export.csv
 *   2. TASK_ANALYSIS_OFFBOARDING_REVIEW_SHEET_URL (published CSV URL)
 *   3. TASK_ANALYSIS_OFFBOARDING_REVIEW_GOOGLE_SHEET_ID (builds gviz CSV export URL)
 *   4. projects/offboarding-review/flagged-workers.csv (re-read + merge self-test)
 *
 * Usage:
 *   npm run offboarding:sync-roster -- --csv "/path/to/Flagged Workers.csv"
 *   npm run offboarding:sync-roster -- --csv roster.csv --apply
 *   npm run offboarding:sync-roster -- --source google_sheets_api --apply
 *   npm run offboarding:sync-roster -- --source published_sheet_url --apply
 *   npm run offboarding:sync-roster -- --status-policy sheet_wins --apply
 */
import "dotenv/config";
import type { OffboardingReviewRoster } from "@/lib/offboarding-review-roster";
import {
  describeOffboardingRosterSyncSources,
  loadOffboardingRosterSourceContent,
  type OffboardingRosterSyncSourceKind,
} from "@/lib/offboarding-review-roster-source";
import type { OffboardingRosterSyncStatusPolicy } from "@/lib/offboarding-review-roster-sync-shared";
import {
  applyOffboardingRosterSync,
  planOffboardingRosterSync,
} from "@/lib/offboarding-review-roster-sync";

function parseArgs(argv: string[]) {
  const out = {
    csv: "",
    source: "" as OffboardingRosterSyncSourceKind | "google_sheets_api" | "",
    sheetUrl: "",
    apply: false,
    roster: "task_writers" as OffboardingReviewRoster,
    statusPolicy: "fill_missing" as OffboardingRosterSyncStatusPolicy,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--csv" && argv[i + 1]) out.csv = argv[++i]!;
    else if (arg === "--source" && argv[i + 1]) {
      out.source = argv[++i]! as OffboardingRosterSyncSourceKind;
    } else if (arg === "--sheet-url" && argv[i + 1]) out.sheetUrl = argv[++i]!;
    else if (arg === "--apply") out.apply = true;
    else if (arg === "--roster" && argv[i + 1]) {
      const value = argv[++i]!;
      if (value === "task_writers" || value === "qa_feedback") out.roster = value;
    } else if (arg === "--status-policy" && argv[i + 1]) {
      const value = argv[++i]!;
      if (
        value === "fill_missing" ||
        value === "sheet_wins" ||
        value === "dashboard_wins"
      ) {
        out.statusPolicy = value;
      }
    }
  }
  return out;
}

function printPlanSummary(
  plan: Awaited<ReturnType<typeof planOffboardingRosterSync>>,
): void {
  console.log(`Roster: ${plan.roster}`);
  console.log(`Source: ${plan.sourceKind} — ${plan.sourceLabel}`);
  console.log(`Local CSV: ${plan.localCsvPath} (${plan.localCsvExists ? "exists" : "missing"})`);
  console.log(`Status policy: ${plan.statusPolicy}`);
  console.log(`Source rows: ${plan.sourceRowCount} · Local CSV rows: ${plan.localCsvRowCount}`);
  console.log(`Add to CSV: ${plan.addedToCsv.length}`);
  console.log(`Update in CSV: ${plan.updatedInCsv.length}`);
  console.log(`Unchanged CSV rows: ${plan.unchangedCsvRows}`);
  console.log(`Status updates: ${plan.statusUpdates.length} (skipped: ${plan.statusSkipped})`);

  if (plan.addedToCsv.length > 0) {
    console.log("\nNew users:");
    for (const row of plan.addedToCsv.slice(0, 20)) {
      console.log(`  + ${row.email}${row.name ? ` (${row.name})` : ""}`);
    }
    if (plan.addedToCsv.length > 20) {
      console.log(`  … and ${plan.addedToCsv.length - 20} more`);
    }
  }

  if (plan.updatedInCsv.length > 0) {
    console.log("\nCSV field updates:");
    for (const row of plan.updatedInCsv.slice(0, 15)) {
      const fields = row.changes.map((c) => c.field).join(", ");
      console.log(`  ~ ${row.email}: ${fields}`);
    }
    if (plan.updatedInCsv.length > 15) {
      console.log(`  … and ${plan.updatedInCsv.length - 15} more`);
    }
  }

  if (plan.statusUpdates.length > 0) {
    console.log("\nWorkflow status updates:");
    for (const row of plan.statusUpdates.slice(0, 15)) {
      console.log(
        `  ~ ${row.email ?? row.userKey}: ${row.from ?? "(none)"} → ${row.to}`,
      );
    }
    if (plan.statusUpdates.length > 15) {
      console.log(`  … and ${plan.statusUpdates.length - 15} more`);
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const configured = describeOffboardingRosterSyncSources(args.roster);

  if (
    !args.csv &&
    !args.sheetUrl &&
    !configured.publishedSheetUrl &&
    !configured.googleSheetId
  ) {
    console.error(
      "No roster source configured. Pass --csv, set GOOGLE_SERVICE_ACCOUNT_JSON + GOOGLE_SHEET_ID, or set SHEET_URL.",
    );
    process.exit(1);
  }

  if (args.source === "google_sheets_api" && !configured.googleSheetsApiConfigured) {
    console.error(
      "Google Sheets API credentials missing. Set GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS.",
    );
    process.exit(1);
  }

  const source = await loadOffboardingRosterSourceContent({
    roster: args.roster,
    csvPath: args.csv || undefined,
    sheetUrl: args.sheetUrl || undefined,
    sourceKind: args.source || undefined,
  });

  if (args.apply) {
    const plan = await applyOffboardingRosterSync({
      roster: args.roster,
      sourceContent: source.content,
      sourceKind: source.sourceKind,
      sourceLabel: source.sourceLabel,
      statusPolicy: args.statusPolicy,
    });
    console.log("Applied offboarding roster sync.\n");
    printPlanSummary(plan);
    return;
  }

  const plan = planOffboardingRosterSync({
    roster: args.roster,
    sourceContent: source.content,
    sourceKind: source.sourceKind,
    sourceLabel: source.sourceLabel,
    statusPolicy: args.statusPolicy,
    applied: false,
  });
  console.log("Dry run (pass --apply to write changes).\n");
  printPlanSummary(plan);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
