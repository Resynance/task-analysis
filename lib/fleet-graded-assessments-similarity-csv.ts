import { csvEscape } from "@/lib/csv-export";
import type { FleetGradedSimilarityResult } from "@/lib/fleet-graded-assessments-similarity";

const SIMILARITY_HEADERS = [
  "jaccard_percent",
  "assessment_id_a",
  "assessment_id_b",
  "writer_email_a",
  "writer_email_b",
  "writer_label_a",
  "writer_label_b",
  "preview_a",
  "preview_b",
] as const;

export function fleetGradedSimilarityResultToCsv(result: FleetGradedSimilarityResult): string {
  const lines: string[] = [SIMILARITY_HEADERS.join(",")];
  for (const p of result.pairs) {
    lines.push(
      [
        csvEscape(p.jaccardPercent),
        csvEscape(p.assessmentIdA),
        csvEscape(p.assessmentIdB),
        csvEscape(p.writerEmailA),
        csvEscape(p.writerEmailB),
        csvEscape(p.writerLabelA),
        csvEscape(p.writerLabelB),
        csvEscape(p.previewA),
        csvEscape(p.previewB),
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
