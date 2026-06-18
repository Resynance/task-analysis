import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { loadCoreTeamApplicantRecords } from "@/lib/core-team-applications-applicants";
import { coreTeamApplicantFromRecord } from "@/lib/core-team-applications";
import type { CoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-shared";
import { runCoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-slack-engagement-analysis";
import {
  collectApplicantSlackMessages,
  formatApplicantSlackTranscript,
} from "@/lib/core-team-applications-slack-messages";
import { saveCoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-slack-engagement-store";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";

export async function runCoreTeamApplicantSlackEngagementInsight(
  prisma: PrismaClient,
  userId: string,
  options?: { additionalContext?: string },
): Promise<{
  analysis: CoreTeamApplicantSlackEngagementAnalysis;
  applicant: ReturnType<typeof coreTeamApplicantFromRecord>;
}> {
  const record = loadCoreTeamApplicantRecords().find(
    (row) => row.userId.trim().toLowerCase() === userId.trim().toLowerCase(),
  );
  if (!record) {
    throw new Error("Applicant not found on dashboard.");
  }

  const llmConfig = await resolveLlmConfig(prisma);
  assertLlmConfigured(llmConfig);

  const collected = collectApplicantSlackMessages({
    userId: record.userId,
    email: record.email,
    displayName: record.displayName,
    slackUserIds: record.slackUserIds,
  });

  const formatted = formatApplicantSlackTranscript(
    collected.channels,
    record.displayName,
  );

  const llmResult = await runCoreTeamApplicantSlackEngagementAnalysis({
    displayName: record.displayName,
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

  await saveCoreTeamApplicantSlackEngagementAnalysis(record.userId, analysis);

  const applicant = coreTeamApplicantFromRecord(record);
  return {
    analysis,
    applicant: { ...applicant, slackEngagement: analysis },
  };
}
