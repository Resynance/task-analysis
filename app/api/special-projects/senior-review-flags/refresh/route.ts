import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { refreshSeniorReviewFlagsFromFleet } from "@/lib/senior-review-flags";
import { seniorReviewFlagsSummary } from "@/lib/senior-review-flags-shared";

export async function POST() {
  try {
    const cookie = await resolveFleetCookieForRequest();
    const { snapshot, savedPath } = await refreshSeniorReviewFlagsFromFleet({
      cookie,
    });

    return NextResponse.json({
      snapshot,
      summary: seniorReviewFlagsSummary(snapshot),
      savedPath,
    });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
