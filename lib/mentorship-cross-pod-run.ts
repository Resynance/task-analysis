import "server-only";

import { statSync } from "node:fs";
import Database from "better-sqlite3";
import { PodMemberRole } from "@/generated/prisma/enums";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  buildCrossPodPodContextInput,
  buildMentorshipCrossPodContextBlock,
  type CrossPodPodContextInput,
} from "@/lib/mentorship-cross-pod-context";
import { runMentorshipCrossPodAnalysis } from "@/lib/mentorship-cross-pod-analysis";
import { buildMentorshipCrossPodSavedPayload } from "@/lib/mentorship-cross-pod-saved";
import type { MentorshipCrossPodStoredResult } from "@/lib/mentorship-cross-pod-types";
import { runPodCoachingInsightGeneration } from "@/lib/mentorship-pod-coaching-run";
import {
  computePodMenteeMetricsFromBundle,
  loadPodMenteeActivityBundle,
} from "@/lib/mentorship-metrics";
import { loadPodCoachingSavedPayload } from "@/lib/mentorship-pod-coaching-load";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";
import {
  resolveSlackdumpSqlitePath,
  type SqliteQuery,
} from "@/lib/slackdump-mentoring-export";
import { loadMentorshipNameByUserId } from "@/lib/mentorship-fleet-display-names";

function podHasCoachingActivity(
  metrics: ReturnType<typeof computePodMenteeMetricsFromBundle>,
): boolean {
  return (
    metrics.totals.promptCount > 0 ||
    metrics.totals.feedbackCount > 0 ||
    metrics.mentees.some((m) => m.promptCount > 0 || m.feedbackCount > 0)
  );
}

async function ensurePodCoachingInsight(
  prisma: PrismaClient,
  podId: string,
): Promise<{ generated: boolean; error: string | null }> {
  try {
    await runPodCoachingInsightGeneration(prisma, podId);
    return { generated: true, error: null };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Pod coaching generation failed.";
    return { generated: false, error: msg };
  }
}

export async function runCrossPodAnalysisGeneration(
  prisma: PrismaClient,
  options?: { additionalContext?: string },
): Promise<MentorshipCrossPodStoredResult> {
  const pods = await prisma.mentorshipPod.findMany({
    orderBy: { name: "asc" },
    include: {
      members: true,
      coachingInsight: true,
    },
  });

  if (pods.length === 0) {
    throw new Error("Create at least one mentorship pod before running cross-pod analysis.");
  }

  const memberKeys = pods.flatMap((pod) => pod.members.map((member) => member.userKey));
  const nameByUserId = await loadMentorshipNameByUserId(prisma, { userKeys: memberKeys });

  let slackDb: SqliteQuery | null = null;
  let slackDbHandle: Database.Database | null = null;
  try {
    const sqlitePath = resolveSlackdumpSqlitePath();
    statSync(sqlitePath);
    slackDbHandle = new Database(sqlitePath, { readonly: true, fileMustExist: true });
    slackDb = slackDbHandle as unknown as SqliteQuery;
  } catch {
    slackDb = null;
    slackDbHandle = null;
  }

  const podContexts: CrossPodPodContextInput[] = [];
  let podsWithGeneratedCoaching = 0;

  try {
    for (const pod of pods) {
      const base = await buildCrossPodPodContextInput(prisma, pod, {
        nameByUserId,
        slackDb,
      });

      let coaching = base.coaching;
      let coachingGeneratedThisRun = false;
      let coachingGenerateError: string | null = null;

      const menteeKeys = pod.members
        .filter((m) => m.role === PodMemberRole.MENTEE)
        .map((m) => m.userKey);

      if (!coaching && menteeKeys.length > 0) {
        const bundle = await loadPodMenteeActivityBundle(prisma, menteeKeys);
        const metrics = computePodMenteeMetricsFromBundle(bundle, nameByUserId);
        if (podHasCoachingActivity(metrics)) {
          const gen = await ensurePodCoachingInsight(prisma, pod.id);
          coachingGeneratedThisRun = gen.generated;
          coachingGenerateError = gen.error;
          if (gen.generated) {
            podsWithGeneratedCoaching += 1;
            const row = await prisma.mentorshipPodCoachingInsight.findUnique({
              where: { podId: pod.id },
            });
            coaching = row
              ? loadPodCoachingSavedPayload(row.reportJson)
              : null;
          }
        }
      }

      podContexts.push({
        ...base,
        coaching,
        coachingGeneratedThisRun,
        coachingGenerateError,
      });
    }
  } finally {
    slackDbHandle?.close();
  }

  const hasAnyActivity = podContexts.some(
    (p) =>
      (p.metricsAllTime &&
        (p.metricsAllTime.totals.promptCount > 0 ||
          p.metricsAllTime.totals.feedbackCount > 0)) ||
      (p.slack && !p.slack.unavailableReason),
  );

  if (!hasAnyActivity) {
    throw new Error(
      "No mentee task/feedback activity or Slack data found across pods. Import activity or refresh the Slack archive, then try again.",
    );
  }

  const contextBlock = buildMentorshipCrossPodContextBlock(podContexts, nameByUserId);

  const cfg = await resolveLlmConfig(prisma);
  assertLlmConfigured(cfg);

  const result = await runMentorshipCrossPodAnalysis({
    podCount: pods.length,
    contextBlock,
    additionalContext: options?.additionalContext,
    llmConfig: cfg,
  });

  const saved = buildMentorshipCrossPodSavedPayload({
    podCount: pods.length,
    podsWithGeneratedCoaching,
    additionalContextPresent: Boolean(options?.additionalContext?.trim()),
    result,
  });

  const reportJson = JSON.parse(JSON.stringify(saved)) as object;

  await prisma.mentorshipCrossPodAnalysis.upsert({
    where: { id: "latest" },
    create: { id: "latest", reportJson },
    update: { reportJson },
  });

  return result;
}
