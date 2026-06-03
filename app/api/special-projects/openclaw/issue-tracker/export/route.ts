import { NextResponse } from "next/server";
import {
  openclawIssuesToCsv,
  openclawIssueTrackerExportFilename,
} from "@/lib/openclaw-issue-tracker-csv";
import { enrichOpenclawIssueTrackerReport } from "@/lib/openclaw-issue-tracker-resolve-names";
import { parseOpenclawIssueTrackerRunReport } from "@/lib/openclaw-issue-tracker-saved";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const latest = await prisma.openclawIssueTrackerRun.findFirst({
    orderBy: { createdAt: "desc" },
  });

  if (!latest) {
    return NextResponse.json(
      { error: "No issue tracker runs yet. Run the tracker or add issues first." },
      { status: 404 },
    );
  }

  const report = parseOpenclawIssueTrackerRunReport(latest.reportJson);
  if (!report) {
    return NextResponse.json(
      { error: "Latest run report could not be parsed." },
      { status: 500 },
    );
  }

  const csv = openclawIssuesToCsv(
    enrichOpenclawIssueTrackerReport(report).issues,
  );

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${openclawIssueTrackerExportFilename()}"`,
      "Cache-Control": "no-store",
    },
  });
}
