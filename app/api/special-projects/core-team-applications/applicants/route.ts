import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addCoreTeamApplicant,
  addCoreTeamApplicantByFleetProfileUrl,
  addCoreTeamApplicantByQuery,
  removeCoreTeamApplicant,
  setCoreTeamApplicantSlackUserIds,
} from "@/lib/core-team-applications";
import { parseManualSlackUserIdsInput } from "@/lib/core-team-applications-slack-user-ids";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";

const bodySchema = z
  .object({
    query: z.string().trim().min(1).optional(),
    userId: z.string().trim().min(1).optional(),
    profileUrl: z.string().trim().min(1).optional(),
    displayName: z.string().trim().min(1).optional(),
    email: z.string().trim().email().nullable().optional(),
    notes: z.string().trim().nullable().optional(),
  })
  .refine((value) => Boolean(value.query || value.userId || value.profileUrl), {
    message: "Provide query (name or email), userId, or profileUrl.",
  })
  .refine(
    (value) => [value.query, value.userId, value.profileUrl].filter(Boolean).length === 1,
    { message: "Provide exactly one of query, userId, or profileUrl." },
  );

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

    if (parsed.data.profileUrl) {
      const result = await addCoreTeamApplicantByFleetProfileUrl(parsed.data.profileUrl, {
        cookie: await resolveFleetCookieForRequest(),
        notes: parsed.data.notes ?? null,
      });
      return NextResponse.json(result);
    }

    if (parsed.data.userId) {
      if (!parsed.data.displayName?.trim()) {
        return NextResponse.json(
          { error: "displayName is required when adding by userId." },
          { status: 400 },
        );
      }
      const result = await addCoreTeamApplicant({
        userId: parsed.data.userId,
        displayName: parsed.data.displayName,
        email: parsed.data.email ?? null,
        notes: parsed.data.notes ?? null,
      });
      return NextResponse.json(result);
    }

    const outcome = await addCoreTeamApplicantByQuery(
      parsed.data.query!,
      parsed.data.notes ?? null,
      { cookie: await resolveFleetCookieForRequest().catch(() => null) },
    );

    if (outcome.kind === "not_found") {
      return NextResponse.json(
        { error: "No user found matching that name or email in users.json or Fleet team search." },
        { status: 404 },
      );
    }
    if (outcome.kind === "ambiguous") {
      return NextResponse.json(
        {
          error: "Multiple users match — pick one from the list.",
          matches: outcome.matches,
        },
        { status: 409 },
      );
    }

    return NextResponse.json({
      applicant: outcome.applicant,
      alreadyListed: outcome.alreadyListed,
    });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}

const deleteQuerySchema = z.object({
  userId: z.string().trim().min(1),
});

const patchBodySchema = z.object({
  userId: z.string().trim().min(1),
  slackUserIds: z.union([z.string(), z.array(z.string())]),
});

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const parsed = patchBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const slackUserIds = Array.isArray(parsed.data.slackUserIds)
      ? parseManualSlackUserIdsInput(parsed.data.slackUserIds.join(" "))
      : parseManualSlackUserIdsInput(parsed.data.slackUserIds);

    const outcome = await setCoreTeamApplicantSlackUserIds(
      parsed.data.userId,
      slackUserIds,
    );
    if (outcome.kind === "not_found") {
      return NextResponse.json({ error: "Applicant not found on dashboard." }, { status: 404 });
    }

    return NextResponse.json({ applicant: outcome.applicant });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const parsed = deleteQuerySchema.safeParse({
      userId: searchParams.get("userId"),
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Query parameter userId is required.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const removed = await removeCoreTeamApplicant(parsed.data.userId);
    if (!removed) {
      return NextResponse.json({ error: "Applicant not found on dashboard." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, userId: parsed.data.userId });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
