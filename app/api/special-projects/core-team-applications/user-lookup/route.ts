import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import {
  searchCoreTeamApplicantUsers,
  searchCoreTeamApplicantUsersFleetOnly,
  searchCoreTeamApplicantUsersWithFleet,
} from "@/lib/core-team-applications-lookup";

const querySchema = z.object({
  q: z.string().trim().min(1),
  fleet: z
    .enum(["0", "1", "true", "false"])
    .optional()
    .transform((value) => value === "1" || value === "true"),
  fleetOnly: z
    .enum(["0", "1", "true", "false"])
    .optional()
    .transform((value) => value === "1" || value === "true"),
});

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const parsed = querySchema.safeParse({
      q: searchParams.get("q"),
      fleet: searchParams.get("fleet") ?? undefined,
      fleetOnly: searchParams.get("fleetOnly") ?? undefined,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Query parameter q is required.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const useFleet = parsed.data.fleet ?? true;
    if (parsed.data.fleetOnly) {
      const cookie = await resolveFleetCookieForRequest();
      const matches = await searchCoreTeamApplicantUsersFleetOnly(parsed.data.q, cookie);
      return NextResponse.json({ matches, source: "fleet" });
    }

    if (useFleet) {
      try {
        const cookie = await resolveFleetCookieForRequest();
        const matches = await searchCoreTeamApplicantUsersWithFleet(parsed.data.q, cookie);
        return NextResponse.json({ matches, source: "fleet+local" });
      } catch (error) {
        const { status } = fleetSessionErrorJson(error);
        if (status === 401 || status === 503) {
          const matches = searchCoreTeamApplicantUsers(parsed.data.q);
          return NextResponse.json({
            matches,
            source: "local",
            fleetUnavailable: true,
          });
        }
        throw error;
      }
    }

    const matches = searchCoreTeamApplicantUsers(parsed.data.q);
    return NextResponse.json({ matches, source: "local" });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
