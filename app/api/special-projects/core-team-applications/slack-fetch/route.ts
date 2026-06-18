import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchCoreTeamApplicationsSlackArchive } from "@/lib/core-team-applications-slackdump";
import { normalizeCoreTeamApplicationsSlackChannelNames } from "@/lib/core-team-applications-slack-channels";
import { CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS } from "@/lib/core-team-slack-analysis-shared";

export const runtime = "nodejs";
export const maxDuration = 300;

const bodySchema = z.object({
  forceFullRefresh: z.boolean().optional(),
  includeChannelUsers: z.boolean().optional(),
  channelNames: z.array(z.string().trim().min(1)).optional(),
});

export async function POST(req: Request) {
  try {
    let body: z.infer<typeof bodySchema> = {};
    try {
      const json = (await req.json()) as unknown;
      const parsed = bodySchema.safeParse(json);
      if (parsed.success) body = parsed.data;
    } catch {
      // Empty body is fine.
    }

    const channelNames = normalizeCoreTeamApplicationsSlackChannelNames(body.channelNames);

    const result = await fetchCoreTeamApplicationsSlackArchive({
      forceFullRefresh: body.forceFullRefresh === true,
      includeChannelUsers: body.includeChannelUsers === true,
      channelNames,
      rollingWindowDays: CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS,
    });
    return NextResponse.json({
      ok: true,
      channelNames: result.channelNames,
      sqlitePath: result.sqlitePath,
      incremental: result.incremental,
      channelCount: result.channelCount,
      archiveTimeWindow: result.archiveTimeWindow,
    });
  } catch (e) {
    const msg =
      e instanceof Error
        ? e.message
        : "Failed to fetch core team Slack archive.";
    console.error("[core-team-applications/slack-fetch]", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
