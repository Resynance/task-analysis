import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { getSeniorReviewFlagsDashboard } from "@/lib/senior-review-flags";
import {
  fetchFleetFeedbackForSeniorReviewFlaggers,
  loadCachedFleetFeedbackCountsForSnapshot,
} from "@/lib/senior-review-flags-flaggers";
import { collectSeniorReviewFlagFlaggers } from "@/lib/senior-review-flags-shared";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 800;

const bodySchema = z.object({
  mode: z.enum(["counts", "full"]).optional(),
  /** @deprecated Use `mode: "full"` instead. */
  skipCached: z.boolean().optional(),
  userIds: z.array(z.string().trim().min(1)).optional(),
});

export async function POST(req: Request) {
  const snapshot = getSeniorReviewFlagsDashboard();
  if (!snapshot) {
    return NextResponse.json({ error: "Senior review flags snapshot not found." }, { status: 404 });
  }

  let body: z.infer<typeof bodySchema> = {};
  try {
    const json = (await req.json()) as unknown;
    const parsed = bodySchema.safeParse(json);
    if (parsed.success) body = parsed.data;
  } catch {
    // Empty body is fine.
  }

  try {
    const cookie = await resolveFleetCookieForRequest();
    const allFlaggers = collectSeniorReviewFlagFlaggers(snapshot);
    const requestedIds = body.userIds?.map((id) => id.trim().toLowerCase()) ?? null;
    const flaggers = requestedIds
      ? allFlaggers.filter((row) =>
          row.flaggerId
            ? requestedIds.includes(row.flaggerId.trim().toLowerCase())
            : false,
        )
      : allFlaggers;

    const mode =
      body.mode ??
      (body.skipCached === false ? "full" : "counts");

    const result = await fetchFleetFeedbackForSeniorReviewFlaggers(prisma, {
      cookie,
      flaggers,
      mode,
    });

    const fleetFeedbackByUserId = {
      ...loadCachedFleetFeedbackCountsForSnapshot(snapshot),
      ...result.updated,
    };

    return NextResponse.json({
      fleetFeedbackByUserId,
      countRefreshed: result.countRefreshed,
      fullFetched: result.fullFetched,
      fetchedCount: result.fullFetched + result.countRefreshed,
      skippedCached: 0,
      failures: result.failures,
    });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
