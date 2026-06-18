import "server-only";

import { PodMemberRole } from "@/generated/prisma/enums";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  buildMentorshipPodCoachingContextBlock,
  collectPodCoachingFeedbackSamples,
} from "@/lib/mentorship-pod-coaching-context";
import { runMentorshipPodCoachingAnalysis } from "@/lib/mentorship-pod-coaching-analysis";
import type { MentorshipPodCoachingStoredResult } from "@/lib/mentorship-pod-coaching-types";
import { buildMentorshipPodCoachingSavedPayload } from "@/lib/mentorship-pod-coaching-saved";
import {
  computePodMenteeMetricsFromBundle,
  loadPodMenteeActivityBundle,
} from "@/lib/mentorship-metrics";
import { loadPodSlackEngagement } from "@/lib/mentorship-slack-engagement";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";
import {
  loadMentorshipNameByUserId,
} from "@/lib/mentorship-fleet-display-names";
import {
  getDisplayNameForUserKey,
} from "@/lib/users-directory";

function podHasCoachingActivity(
  metrics: ReturnType<typeof computePodMenteeMetricsFromBundle>,
): boolean {
  return (
    metrics.totals.promptCount > 0 ||
    metrics.totals.feedbackCount > 0 ||
    metrics.mentees.some((m) => m.promptCount > 0 || m.feedbackCount > 0)
  );
}

export async function runPodCoachingInsightGeneration(
  prisma: PrismaClient,
  podId: string,
  options?: { additionalContext?: string },
): Promise<MentorshipPodCoachingStoredResult> {
  const pod = await prisma.mentorshipPod.findUnique({
    where: { id: podId },
    include: { members: true },
  });
  if (!pod) {
    throw new Error("Pod not found.");
  }

  const menteeKeys = pod.members
    .filter((m) => m.role === PodMemberRole.MENTEE)
    .map((m) => m.userKey);
  if (menteeKeys.length === 0) {
    throw new Error("Add at least one mentee before generating coaching insights.");
  }

  const nameByUserId = await loadMentorshipNameByUserId(prisma, {
    userKeys: pod.members.map((member) => member.userKey),
  });
  const bundle = await loadPodMenteeActivityBundle(prisma, menteeKeys);
  const metrics = computePodMenteeMetricsFromBundle(bundle, nameByUserId);
  if (!podHasCoachingActivity(metrics)) {
    throw new Error(
      "No imported tasks or QA feedback created by mentees yet. Import activity first, then generate.",
    );
  }

  const feedbackWithBody = await prisma.feedback.findMany({
    select: {
      body: true,
      extra: true,
      createdById: true,
      createdByName: true,
      createdByEmail: true,
      createdAt: true,
      sourceCreated: true,
    },
  });

  const feedbackSamples = collectPodCoachingFeedbackSamples(
    bundle,
    nameByUserId,
    feedbackWithBody,
  );

  const mentorLabels = pod.members
    .filter((m) => m.role === PodMemberRole.MENTOR)
    .map((m) => getDisplayNameForUserKey(m.userKey, nameByUserId));

  const slack = loadPodSlackEngagement({
    podName: pod.name,
    podDescription: pod.description,
    mentorUserKeys: pod.members
      .filter((m) => m.role === PodMemberRole.MENTOR)
      .map((m) => m.userKey),
    podMembers: pod.members.map((m) => ({
      userKey: m.userKey,
      role: m.role as "MENTOR" | "MENTEE",
    })),
    podMemberUserKeys: pod.members.map((m) => m.userKey),
  });

  const contextBlock = buildMentorshipPodCoachingContextBlock({
    bundle,
    nameByUserId,
    slack,
    feedbackSamples,
  });

  const cfg = await resolveLlmConfig(prisma);
  assertLlmConfigured(cfg);

  const result = await runMentorshipPodCoachingAnalysis({
    podName: pod.name,
    podDescription: pod.description,
    mentorLabels,
    contextBlock,
    additionalContext: options?.additionalContext,
    llmConfig: cfg,
  });

  const saved = buildMentorshipPodCoachingSavedPayload({
    podName: pod.name,
    additionalContextPresent: Boolean(options?.additionalContext?.trim()),
    result,
  });

  const reportJson = JSON.parse(JSON.stringify(saved)) as object;

  await prisma.mentorshipPodCoachingInsight.upsert({
    where: { podId },
    create: { podId, reportJson },
    update: { reportJson },
  });

  return result;
}
