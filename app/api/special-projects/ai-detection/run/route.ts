import { NextResponse } from "next/server";
import { z } from "zod";
import { runAiDetectionLlm } from "@/lib/ai-detection";
import { prisma } from "@/lib/prisma";
import { parseEnvFilter } from "@/lib/task-environment";
import { parseProjectFilter, UNASSIGNED_PROJECT_QUERY } from "@/lib/task-project";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  project: z.string().trim().min(1),
  env: z.string().trim().optional(),
});

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as unknown;
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const projectFilter = parseProjectFilter({ project: parsed.data.project });
  if (projectFilter === "all" || projectFilter === UNASSIGNED_PROJECT_QUERY) {
    return NextResponse.json({ error: "Select a specific project." }, { status: 400 });
  }

  const envFilter = parseEnvFilter({ env: parsed.data.env ?? "all" });

  try {
    const report = await runAiDetectionLlm(prisma, {
      projectFilter,
      envFilter,
      userProfiles: loadUserLookupProfiles(),
    });
    return NextResponse.json({ report });
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI detection failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
