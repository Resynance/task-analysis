import { NextResponse } from "next/server";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";
import {
  NEW_USERS_MAX_JOIN_DAYS,
  parseNewUsersReportSearchParams,
} from "@/lib/new-users-report";
import { runNewUsersTaskQualityAnalysis } from "@/lib/new-users-themes";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_ADDITIONAL_CONTEXT_CHARS = 8000;

export async function POST(request: Request) {
  let maxJoinDays = NEW_USERS_MAX_JOIN_DAYS;
  let additionalContext: string | undefined;
  let project = parseNewUsersReportSearchParams({});
  let guidelineFilterIds: string[] | undefined;
  try {
    const ct = request.headers.get("content-type") ?? "";
    if (ct.includes("application/json")) {
      const body = (await request.json()) as {
        maxJoinDays?: unknown;
        additionalContext?: unknown;
        project?: unknown;
        guidelineIds?: unknown;
      };
      if (typeof body.maxJoinDays === "number" && Number.isFinite(body.maxJoinDays)) {
        maxJoinDays = Math.min(90, Math.max(1, Math.floor(body.maxJoinDays)));
      }
      if (typeof body.additionalContext === "string") {
        additionalContext = body.additionalContext.slice(
          0,
          MAX_ADDITIONAL_CONTEXT_CHARS,
        );
      }
      if (typeof body.project === "string") {
        project = parseNewUsersReportSearchParams({ project: body.project });
      }
      if (Array.isArray(body.guidelineIds)) {
        guidelineFilterIds = [
          ...new Set(
            body.guidelineIds
              .filter((id): id is string => typeof id === "string")
              .map((id) => id.trim())
              .filter(Boolean),
          ),
        ];
      }
    }
  } catch {
    // optional body
  }

  try {
    const llm = await resolveLlmConfig(prisma);
    assertLlmConfigured(llm);
    const result = await runNewUsersTaskQualityAnalysis(prisma, llm, {
      maxJoinDays,
      additionalContext,
      project,
      guidelineFilterIds,
    });
    return NextResponse.json({
      ok: true,
      report: result.report,
      strongTaskCount: result.strongTaskCount,
      weakTaskCount: result.weakTaskCount,
      strongSamplesUsed: result.strongSamplesUsed,
      weakSamplesUsed: result.weakSamplesUsed,
      guidelineRefs: result.guidelineRefs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Task quality analysis failed.";
    const status =
      message.includes("No EXCELLENT") || message.includes("scored tasks")
        ? 400
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
