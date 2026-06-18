import { NextResponse } from "next/server";
import { z } from "zod";
import { importCoreTeamInterestApplicationSurvey } from "@/lib/core-team-applications-interest-survey";
import { loadCoreTeamApplicationsDashboard } from "@/lib/core-team-applications";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  csvPath: z.string().trim().optional(),
  syncApplicants: z.boolean().optional(),
});

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as unknown;
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const result = await importCoreTeamInterestApplicationSurvey({
      csvPath: parsed.data.csvPath ?? null,
      syncApplicants: parsed.data.syncApplicants ?? true,
    });
    const dashboard = await loadCoreTeamApplicationsDashboard();
    return NextResponse.json({ result, dashboard });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to import interest application survey.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
