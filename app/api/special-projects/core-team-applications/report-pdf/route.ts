import { NextResponse } from "next/server";
import { z } from "zod";
import { loadCoreTeamApplicantReportPdfInput } from "@/lib/core-team-applications-report-pdf-data";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";

const bodySchema = z.object({
  userId: z.string().trim().min(1),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const cookie = await resolveFleetCookieForRequest().catch(() => null);
    const report = await loadCoreTeamApplicantReportPdfInput({
      userId: parsed.data.userId,
      cookie,
    });

    return NextResponse.json({ report });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to build application report.";
    const status = message.includes("not found") ? 404 : 500;
    if (status === 500) {
      const fleet = fleetSessionErrorJson(error);
      if (fleet.status !== 500) {
        return NextResponse.json({ error: fleet.error }, { status: fleet.status });
      }
    }
    return NextResponse.json({ error: message }, { status });
  }
}
