import { NextResponse } from "next/server";
import { fetchWriterQualityAlertsArchive } from "@/lib/writer-quality-analysis-slackdump";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST() {
  try {
    const sqlitePath = await fetchWriterQualityAlertsArchive();
    return NextResponse.json({ ok: true, sqlitePath });
  } catch (e) {
    const msg =
      e instanceof Error ? e.message : "Failed to refresh writer-quality-alerts archive.";
    console.error("[writer-quality-analysis/refresh]", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
