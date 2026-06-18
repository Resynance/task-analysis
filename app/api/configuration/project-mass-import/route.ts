import { NextResponse } from "next/server";
import { z } from "zod";
import {
  listProjectMassImportOptions,
  parseProjectMassImportSelection,
  parseProjectMassImportWindowDays,
  runProjectMassImport,
} from "@/lib/configuration-project-mass-import";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  project: z.string().trim().min(1),
  includeDisk: z.boolean().optional(),
  includeFleet: z.boolean().optional(),
  includeNonProduction: z.boolean().optional(),
  windowDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).optional(),
});

export async function GET() {
  try {
    const projects = await listProjectMassImportOptions(prisma);
    return NextResponse.json({ projects });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to list projects.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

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

    const projectFilter = parseProjectMassImportSelection(parsed.data.project);
    if (!projectFilter) {
      return NextResponse.json({ error: "Select a supported project." }, { status: 400 });
    }

    const windowDays = parseProjectMassImportWindowDays(parsed.data.windowDays) ?? 14;

    let cookie: string | null = null;
    if (parsed.data.includeFleet) {
      cookie = await resolveFleetCookieForRequest();
    }

    const result = await runProjectMassImport(prisma, {
      projectFilter,
      cookie,
      includeDisk: parsed.data.includeDisk,
      includeFleet: parsed.data.includeFleet,
      includeNonProduction: parsed.data.includeNonProduction,
      windowDays,
    });

    return NextResponse.json(result);
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
