#!/usr/bin/env npx tsx
/**
 * Merge a hydrated Fleet grading page (`document.documentElement.outerHTML` save)
 * into the graded-assessments export JSON as `detail` for matching `assessmentId`.
 *
 * Usage:
 *   npx tsx tooling/ingest-fleet-grade-saved-dom.ts \\
 *     --input projects/fleet-graded-assessments/outer.html \\
 *     --merge-export
 *
 * Options:
 *   --input PATH      Saved DOM file (required)
 *   --assessment-id   Override UUID inferred from `/work/assessments/grade/{uuid}` in the HTML
 *   --merge-export    Merge into TASK_ANALYSIS default export path (see lib/repo-paths)
 *   --output PATH     Write only the detail JSON fragment (omit when using --merge-export)
 */
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  extractFleetAssessmentIdFromSavedDomHtml,
  parseFleetGradedAssessmentSavedDomHtml,
  type FleetGradedAssessmentDetail,
  type FleetGradedAssessmentsExport,
  type FleetGradedAssessmentRow,
} from "../lib/fleet-graded-assessments";
import { getGradedAssessmentsJsonAbsolute } from "../lib/repo-paths";

function parseArgs(argv: string[]) {
  let input: string | null = null;
  let assessmentId: string | null = null;
  let mergeExport = false;
  let output: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--input" && argv[i + 1]) {
      input = argv[++i]!;
    } else if (a === "--assessment-id" && argv[i + 1]) {
      assessmentId = argv[++i]!.trim().toLowerCase();
    } else if (a === "--merge-export") {
      mergeExport = true;
    } else if (a === "--output" && argv[i + 1]) {
      output = argv[++i]!;
    }
  }

  return { input, assessmentId, mergeExport, output };
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.input) {
    throw new Error("Pass --input path/to/saved-outer.html");
  }

  const absInput = path.resolve(args.input);
  const html = readFileSync(absInput, "utf8");

  let id =
    args.assessmentId ?? extractFleetAssessmentIdFromSavedDomHtml(html)?.toLowerCase() ?? null;
  if (!id) {
    throw new Error(
      "Could not find assessment UUID (expected `/work/assessments/grade/{uuid}` in HTML); pass `--assessment-id`.",
    );
  }

  const detail: FleetGradedAssessmentDetail = parseFleetGradedAssessmentSavedDomHtml(html);

  if (!args.mergeExport) {
    const out =
      args.output ?? path.join(path.dirname(absInput), `grade-detail-${id}.fragment.json`);
    writeFileSync(out, `${JSON.stringify({ assessmentId: id, detail }, null, 2)}\n`, "utf8");
    console.log(`Wrote ${out} (${detail.criteria.length} criteria).`);
    return;
  }

  const exportAbs = path.resolve(getGradedAssessmentsJsonAbsolute());
  let data: FleetGradedAssessmentsExport;
  try {
    data = JSON.parse(readFileSync(exportAbs, "utf8")) as FleetGradedAssessmentsExport;
  } catch {
    throw new Error(`Could not read export JSON at ${exportAbs}`);
  }

  if (!Array.isArray(data.assessments)) {
    throw new Error("Invalid assessments export.");
  }

  const idx = data.assessments.findIndex(
    (r: FleetGradedAssessmentRow) => r.assessmentId.toLowerCase() === id.toLowerCase(),
  );
  if (idx === -1) {
    throw new Error(`No row with assessmentId ${id} in ${exportAbs}`);
  }

  const row = data.assessments[idx]!;
  row.detail = detail;
  data.withDetails = true;

  writeFileSync(exportAbs, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  console.log(
    `Merged ${detail.criteria.length} criteria into ${exportAbs} (row ${idx + 1}, ${row.writerEmail ?? id}).`,
  );
}

try {
  main();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
