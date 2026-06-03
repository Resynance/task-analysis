import { loadGradedAssessmentsExport } from "@/lib/fleet-graded-assessments";
import { fleetGradedSimilarityResultToCsv } from "@/lib/fleet-graded-assessments-similarity-csv";
import {
  parseFleetGradedSimilarityMinPercent,
  runFleetGradedAssessmentsSimilarityCheck,
  shouldRunFleetGradedSimilarity,
} from "@/lib/fleet-graded-assessments-similarity";

export const dynamic = "force-dynamic";

function searchParamsToRecord(
  searchParams: URLSearchParams,
): Record<string, string | string[]> {
  const record: Record<string, string | string[]> = {};
  for (const [key, value] of searchParams.entries()) {
    const existing = record[key];
    if (existing === undefined) {
      record[key] = value;
    } else if (Array.isArray(existing)) {
      existing.push(value);
    } else {
      record[key] = [existing, value];
    }
  }
  return record;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const sp = searchParamsToRecord(searchParams);

  if (!shouldRunFleetGradedSimilarity(sp.run)) {
    return new Response(
      "Add query run=1 (and optional min=25 for overlap threshold) to export similarity pairs.\n",
      { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );
  }

  const data = loadGradedAssessmentsExport();
  if (!data) {
    return new Response("No graded assessments export found on disk.\n", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const minPct = parseFleetGradedSimilarityMinPercent(sp.min);
  const result = runFleetGradedAssessmentsSimilarityCheck(data, { minJaccardPercent: minPct });
  const csv = fleetGradedSimilarityResultToCsv(result);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fleet-graded-similarity-min${minPct}-${stamp}.csv"`,
    },
  });
}
