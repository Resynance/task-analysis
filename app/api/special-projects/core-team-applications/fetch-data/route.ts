import { NextResponse } from "next/server";
import { z } from "zod";
import {
  coreTeamApplicantFromRecord,
  fetchCoreTeamApplicantFleetData,
  mergeApplicantFleetData,
} from "@/lib/core-team-applications";
import { loadCoreTeamApplicantRecords } from "@/lib/core-team-applications-applicants";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  userId: z.string().trim().min(1),
  displayName: z.string().trim().nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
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

    const userId = parsed.data.userId;
    const listed = loadCoreTeamApplicantRecords().find(
      (row) => row.userId.toLowerCase() === userId.toLowerCase(),
    );
    if (!listed) {
      return NextResponse.json(
        { error: "Applicant is not on the dashboard. Add them first." },
        { status: 404 },
      );
    }

    const cookie = await resolveFleetCookieForRequest();
    const fetched = await fetchCoreTeamApplicantFleetData(prisma, {
      cookie,
      userId,
      displayName: parsed.data.displayName ?? listed.displayName,
      email: parsed.data.email ?? listed.email,
    });

    const applicant = mergeApplicantFleetData(
      coreTeamApplicantFromRecord(listed),
      fetched,
    );

    return NextResponse.json({ applicant, fetched });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
