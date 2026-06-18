import { NextResponse } from "next/server";
import { z } from "zod";
import { loadCoreTeamApplicationsDashboard } from "@/lib/core-team-applications";
import { importCoreTeamShortlist } from "@/lib/core-team-applications-shortlist";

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
    const result = await importCoreTeamShortlist({
      csvPath: parsed.data.csvPath ?? null,
      syncApplicants: parsed.data.syncApplicants ?? true,
    });
    const dashboard = await loadCoreTeamApplicationsDashboard();
    return NextResponse.json({ result, dashboard });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to import shortlist CSV.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
