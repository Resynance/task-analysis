import { csvEscape } from "@/lib/csv-export";
import type { FleetGradedAssessmentsExport } from "@/lib/fleet-graded-assessments";

const ASSESSMENT_HEADERS = [
  "assessment_id",
  "writer_name",
  "writer_email",
  "cohort_label",
  "score_numerator",
  "score_denominator",
  "graded_at_iso",
  "grade_path",
  "submitted_prompt",
  "detail_criteria_count",
  "detail_parse_note",
] as const;

/** Full export: one row per assessment in the JSON snapshot. */
export function fleetGradedAssessmentsExportToCsv(data: FleetGradedAssessmentsExport): string {
  const lines: string[] = [ASSESSMENT_HEADERS.join(",")];
  for (const r of data.assessments) {
    const crit = r.detail?.criteria?.length ?? 0;
    const note = r.detail?.parseNote ?? "";
    lines.push(
      [
        csvEscape(r.assessmentId),
        csvEscape(r.writerName),
        csvEscape(r.writerEmail),
        csvEscape(r.cohortLabel),
        csvEscape(r.scoreNumerator),
        csvEscape(r.scoreDenominator),
        csvEscape(r.gradedAtIso),
        csvEscape(r.gradePath),
        csvEscape(r.submittedPrompt ?? ""),
        csvEscape(crit),
        csvEscape(note),
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
