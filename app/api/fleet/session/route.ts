import { NextResponse } from "next/server";
import {
  fleetSessionErrorJson,
  getFleetSessionStatus,
  refreshFleetSession,
} from "@/lib/fleet-session-api";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getFleetSessionStatus());
}

export async function POST() {
  try {
    const refreshed = await refreshFleetSession();
    return NextResponse.json({
      ok: true,
      status: getFleetSessionStatus(),
      accessTokenExpiresAt: refreshed.accessTokenExpiresAt,
      refreshedAtIso: refreshed.refreshedAtIso,
    });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
