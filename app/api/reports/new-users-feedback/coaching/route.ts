import { NextResponse } from "next/server";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";
import {
  NEW_USERS_MAX_JOIN_DAYS,
  parseNewUsersReportSearchParams,
} from "@/lib/new-users-report";
import { runNewUsersFeedbackCoachingAnalysis } from "@/lib/new-users-feedback-coaching";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_ADDITIONAL_CONTEXT_CHARS = 8000;

export async function POST(request: Request) {
  let maxJoinDays = NEW_USERS_MAX_JOIN_DAYS;
  let additionalContext: string | undefined;
  let project = parseNewUsersReportSearchParams({});
  try {
    const ct = request.headers.get("content-type") ?? "";
    if (ct.includes("application/json")) {
      const body = (await request.json()) as {
        maxJoinDays?: unknown;
        additionalContext?: unknown;
        project?: unknown;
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
    }
  } catch {
    // optional body
  }

  try {
    const llm = await resolveLlmConfig(prisma);
    assertLlmConfigured(llm);
    const result = await runNewUsersFeedbackCoachingAnalysis(prisma, llm, {
      maxJoinDays,
      additionalContext,
      project,
    });
    return NextResponse.json({
      ok: true,
      report: result.report,
      feedbackCount: result.feedbackCount,
      samplesUsed: result.samplesUsed,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Feedback coaching analysis failed.";
    const status = message.includes("No QA feedback") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
