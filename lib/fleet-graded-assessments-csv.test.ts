import { describe, expect, it } from "vitest";

import type { FleetGradedAssessmentsExport } from "@/lib/fleet-graded-assessments";
import { fleetGradedAssessmentsExportToCsv } from "@/lib/fleet-graded-assessments-csv";
import { fleetGradedSimilarityResultToCsv } from "@/lib/fleet-graded-assessments-similarity-csv";
import type { FleetGradedSimilarityResult } from "@/lib/fleet-graded-assessments-similarity";

describe("fleetGradedAssessmentsExportToCsv", () => {
  it("writes header and one escaped row", () => {
    const data: FleetGradedAssessmentsExport = {
      exportedAt: "2026-05-01T12:00:00Z",
      sourceUrl: "https://example.com/list",
      baseUrl: "https://example.com",
      rowCount: 1,
      emailFilter: [],
      fetchLimit: null,
      withDetails: true,
      assessments: [
        {
          assessmentId: "abc-123",
          writerName: 'Name, "Quoted"',
          writerEmail: "a@b.co",
          cohortLabel: "C1",
          submittedPrompt: "Line one\nLine two",
          scoreNumerator: 10,
          scoreDenominator: 20,
          gradedAtIso: "2026-04-30",
          gradePath: "/work/assessments/grade/abc-123",
          detail: {
            criteria: [{ title: "t", earned: 1, possible: 2, response: null, feedback: null }],
            parseNote: "ok",
          },
        },
      ],
    };
    const csv = fleetGradedAssessmentsExportToCsv(data);
    expect(csv).toContain(
      "assessment_id,writer_name,writer_email,cohort_label,score_numerator,score_denominator,graded_at_iso,grade_path,submitted_prompt,detail_criteria_count,detail_parse_note",
    );
    expect(csv).toContain(
      '"Name, ""Quoted""",a@b.co,C1,10,20,2026-04-30,/work/assessments/grade/abc-123,"Line one\nLine two",1,ok',
    );
  });
});

describe("fleetGradedSimilarityResultToCsv", () => {
  it("writes pair rows", () => {
    const result: FleetGradedSimilarityResult = {
      minJaccardPercent: 25,
      maxPairs: 250,
      totalRows: 2,
      comparableCount: 2,
      skippedShortPrompt: 0,
      pairsCompared: 1,
      pairCount: 1,
      cappedPairs: false,
      maxOverlapPercent: 90,
      pairs: [
        {
          assessmentIdA: "a1",
          assessmentIdB: "b2",
          writerLabelA: "A",
          writerLabelB: "B",
          writerEmailA: "x@y.com",
          writerEmailB: null,
          jaccardPercent: 88,
          previewA: "p,a",
          previewB: "p,b",
        },
      ],
    };
    const csv = fleetGradedSimilarityResultToCsv(result);
    expect(csv).toContain(
      "jaccard_percent,assessment_id_a,assessment_id_b,writer_email_a,writer_email_b,writer_label_a,writer_label_b,preview_a,preview_b",
    );
    expect(csv).toContain("88,a1,b2,x@y.com,,A,B,\"p,a\",\"p,b\"");
  });
});
