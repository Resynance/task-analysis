#!/usr/bin/env npx tsx
/**
 * Extract the grading list table (writers + submitted prompts) from a DevTools HAR
 * captured while `/work/assessments/grade` is open, then write or merge into the export JSON.
 *
 * Usage:
 *   npx tsx tooling/ingest-fleet-grade-har.ts --input ~/Documents/grading3.har --merge-export
 *   npx tsx tooling/ingest-fleet-grade-har.ts --input ./capture.har --output ./out.json
 *
 * Options:
 *   --input PATH       HAR file (required)
 *   --merge-export     Merge into default `projects/.../assessments.json` (keeps existing `detail` by id)
 *   --replace-export   Write default export path from HAR list only (no merge)
 *   --output PATH      Write JSON elsewhere (omit with --merge-export / --replace-export)
 */
import "dotenv/config";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  extractFleetGradedAssessmentsListHtmlFromHarJson,
  mergeFleetGradedAssessmentListIntoExport,
  parseFleetGradedAssessmentsListHtml,
  type FleetGradedAssessmentsExport,
} from "../lib/fleet-graded-assessments";
import { getGradedAssessmentsJsonAbsolute } from "../lib/repo-paths";

function parseArgs(argv: string[]) {
  let input: string | null = null;
  let mergeExport = false;
  let replaceExport = false;
  let output: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--input" && argv[i + 1]) {
      input = argv[++i]!;
    } else if (a === "--merge-export") {
      mergeExport = true;
    } else if (a === "--replace-export") {
      replaceExport = true;
    } else if (a === "--output" && argv[i + 1]) {
      output = argv[++i]!;
    }
  }

  return { input, mergeExport, replaceExport, output };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input) {
    throw new Error("Pass --input path/to/capture.har");
  }
  if (args.mergeExport && args.replaceExport) {
    throw new Error("Use only one of --merge-export or --replace-export.");
  }

  const absInput = path.resolve(args.input);
  const harText = readFileSync(absInput, "utf8");
  const har = JSON.parse(harText) as unknown;
  const html = extractFleetGradedAssessmentsListHtmlFromHarJson(har);
  if (!html) {
    throw new Error(
      "No HTML document found for URL path /work/assessments/grade in HAR — capture while the grading list page is loaded.",
    );
  }

  const listRows = parseFleetGradedAssessmentsListHtml(html);
  if (listRows.length === 0) {
    throw new Error("Parsed 0 table rows from HAR HTML — Fleet markup may have changed again.");
  }

  const withPrompts = listRows.filter((r) => (r.submittedPrompt?.length ?? 0) > 0).length;
  console.log(
    `Parsed ${listRows.length} row(s); ${withPrompts} with submittedPrompt from list HTML.`,
  );

  const exportAbs = path.resolve(getGradedAssessmentsJsonAbsolute());
  let outPath = args.output ? path.resolve(args.output) : exportAbs;

  let payload: FleetGradedAssessmentsExport;

  if (args.replaceExport) {
    outPath = exportAbs;
    payload = mergeFleetGradedAssessmentListIntoExport(null, listRows, {
      sourceUrl: "https://www.fleetai.com/work/assessments/grade/",
    });
  } else if (args.mergeExport) {
    outPath = exportAbs;
    let existing: FleetGradedAssessmentsExport | null = null;
    try {
      existing = JSON.parse(readFileSync(exportAbs, "utf8")) as FleetGradedAssessmentsExport;
    } catch {
      existing = null;
    }
    payload = mergeFleetGradedAssessmentListIntoExport(existing, listRows, {
      sourceUrl: existing?.sourceUrl ?? "https://www.fleetai.com/work/assessments/grade/",
    });
  } else if (args.output) {
    payload = mergeFleetGradedAssessmentListIntoExport(null, listRows, {
      sourceUrl: "https://www.fleetai.com/work/assessments/grade/",
    });
  } else {
    throw new Error("Pass --merge-export, --replace-export, or --output path.json");
  }

  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`Wrote ${outPath}`);
}

try {
  main();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
