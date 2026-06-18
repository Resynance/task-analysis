import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import type { CoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-shared";
import { runCoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-slack-engagement-analysis";
import {
  collectApplicantSlackMessages,
  filterApplicantSlackMessagesToWindow,
  formatApplicantSlackTranscript,
} from "@/lib/core-team-applications-slack-messages";
import { coreTeamSlackAnalysisActivityWindow } from "@/lib/core-team-slack-analysis-shared";
import { saveCoreTeamSlackAnalysisEngagementAnalysis } from "@/lib/core-team-slack-analysis-engagement-store";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";

export async function runCoreTeamSlackAnalysisUserEngagementInsight(
  prisma: PrismaClient,
  slackUserId: string,
  options?: {
    displayName?: string;
    additionalContext?: string;
    projectRoot?: string;
  },
): Promise<{ analysis: CoreTeamApplicantSlackEngagementAnalysis }> {
  const normalizedId = slackUserId.trim().toUpperCase();
  if (!normalizedId) {
    throw new Error("Slack user id is required.");
  }

  const llmConfig = await resolveLlmConfig(prisma);
  assertLlmConfigured(llmConfig);

  const displayName = options?.displayName?.trim() || normalizedId;
  const activityWindow = coreTeamSlackAnalysisActivityWindow();
  const collected = filterApplicantSlackMessagesToWindow(
    collectApplicantSlackMessages({
      userId: normalizedId,
      email: null,
      displayName,
      slackUserIds: [normalizedId],
      projectRoot: options?.projectRoot,
    }),
    activityWindow.sinceSec,
    activityWindow.untilSec,
  );

  const formatted = formatApplicantSlackTranscript(collected.channels, displayName);

  const llmResult = await runCoreTeamApplicantSlackEngagementAnalysis({
    displayName,
    transcript: formatted.transcript,
    transcriptTruncated: formatted.truncated,
    channelCount: collected.channels.length,
    messageCount: collected.messageCount,
    responseCount: collected.responseCount,
    transcriptMessageCount: formatted.includedMessageCount,
    additionalContext: options?.additionalContext,
    llmConfig,
  });

  const analysis: CoreTeamApplicantSlackEngagementAnalysis = {
    analyzedAtIso: new Date().toISOString(),
    ...llmResult,
    messageStats: {
      channelCount: collected.channels.length,
      messageCount: collected.messageCount,
      responseCount: collected.responseCount,
      transcriptMessageCount: formatted.includedMessageCount,
      transcriptTruncated: formatted.truncated,
    },
  };

  await saveCoreTeamSlackAnalysisEngagementAnalysis(normalizedId, analysis);

  return { analysis };
}
