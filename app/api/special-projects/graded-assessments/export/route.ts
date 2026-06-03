import { loadGradedAssessmentsExport } from "@/lib/fleet-graded-assessments";
import { fleetGradedAssessmentsExportToCsv } from "@/lib/fleet-graded-assessments-csv";

export const dynamic = "force-dynamic";

export async function GET() {
  const data = loadGradedAssessmentsExport();
  if (!data) {
    return new Response("No graded assessments export found on disk.\n", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const csv = fleetGradedAssessmentsExportToCsv(data);
  const stamp = data.exportedAt.slice(0, 10).replace(/-/g, "");
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fleet-graded-assessments-${stamp}.csv"`,
    },
  });
}
