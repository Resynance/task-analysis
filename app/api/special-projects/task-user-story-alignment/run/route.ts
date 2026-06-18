import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { runTaskUserStoryAlignmentLlm } from "@/lib/task-user-story-alignment";
import { parseProjectFilter, UNASSIGNED_PROJECT_QUERY } from "@/lib/task-project";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  project: z.string().trim().min(1),
  minCoverage: z.number().int().min(5).max(80).optional(),
  onlyHeuristicFlags: z.boolean().optional(),
  model: z.string().trim().optional(),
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

  try {
    const report = await runTaskUserStoryAlignmentLlm(prisma, {
      projectFilter,
      minKeywordCoveragePercent: parsed.data.minCoverage,
      onlyHeuristicFlags: parsed.data.onlyHeuristicFlags ?? true,
      model: parsed.data.model ?? null,
      userProfiles: loadUserLookupProfiles(),
    });
    return NextResponse.json({ report });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Alignment review failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
