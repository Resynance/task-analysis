#!/usr/bin/env npx tsx
/**
 * Compare a Google Sheet CSV export against the offboarding dashboard roster.
 *
 * Usage:
 *   npm run offboarding:compare-roster -- --csv "/path/to/export.csv"
 *   npm run offboarding:compare-roster -- --csv export.csv --out-only-on-dashboard only-on-dashboard.csv
 */
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { compareOffboardingRosterExport } from "@/lib/offboarding-review-roster-compare";
import { offboardingReviewWorkflowStatusLabel } from "@/lib/offboarding-review-workflow-status";
import type { OffboardingReviewRoster } from "@/lib/offboarding-review-roster";

function parseArgs(argv: string[]) {
  const out = {
    csv: "",
    outOnlyOnDashboard: "",
    roster: "task_writers" as OffboardingReviewRoster,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--csv" && argv[i + 1]) out.csv = argv[++i]!;
    else if (arg === "--out-only-on-dashboard" && argv[i + 1]) {
      out.outOnlyOnDashboard = argv[++i]!;
    } else if (arg === "--roster" && argv[i + 1]) {
      const value = argv[++i]!;
      if (value === "task_writers" || value === "qa_feedback") out.roster = value;
    }
  }
  return out;
}

function statusLabel(value: string | null | undefined): string {
  if (!value) return "—";
  try {
    return offboardingReviewWorkflowStatusLabel(
      value as Parameters<typeof offboardingReviewWorkflowStatusLabel>[0],
    );
  } catch {
    return value;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.csv) {
    console.error("Pass --csv /path/to/export.csv");
    process.exit(1);
  }
  const csvPath = path.resolve(args.csv);
  const content = readFileSync(csvPath, "utf8");
  const result = compareOffboardingRosterExport({
    roster: args.roster,
    exportCsvContent: content,
  });

  console.log(`Dashboard: ${result.dashboardRowCount} · Export: ${result.exportRowCount}`);
  console.log(
    `Matched: ${result.matchedCount} · In sync: ${result.inSyncCount} · Differing: ${result.differing.length}`,
  );

  if (result.missingFromDashboard.length > 0) {
    console.log(`\nMissing from dashboard (${result.missingFromDashboard.length}):`);
    for (const row of result.missingFromDashboard) {
      console.log(`  + ${row.email ?? row.name}${row.workflowStatus ? ` · ${statusLabel(row.workflowStatus)}` : ""}`);
    }
  }

  if (result.onlyOnDashboard.length > 0) {
    if (args.outOnlyOnDashboard) {
      const outPath = path.resolve(args.outOnlyOnDashboard);
      writeFileSync(
        outPath,
        result.onlyOnDashboardCsv.endsWith("\n")
          ? result.onlyOnDashboardCsv
          : `${result.onlyOnDashboardCsv}\n`,
        "utf8",
      );
      console.log(`\nWrote only-on-dashboard CSV (${result.onlyOnDashboard.length} rows): ${outPath}`);
    } else {
      console.log(`\nOnly on dashboard (${result.onlyOnDashboard.length}) — paste into sheet:`);
      console.log(result.onlyOnDashboardCsv.trimEnd());
    }
  }

  if (result.differing.length > 0) {
    console.log(`\nField differences (${result.differing.length}):`);
    for (const row of result.differing) {
      console.log(`  ~ ${row.email ?? row.name}`);
      for (const change of row.changes) {
        console.log(`      ${change.field}: ${change.from ?? "—"} → ${change.to ?? "—"}`);
      }
    }
  }

  if (
    result.missingFromDashboard.length === 0 &&
    result.onlyOnDashboard.length === 0 &&
    result.differing.length === 0
  ) {
    console.log("\nNo differences.");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
