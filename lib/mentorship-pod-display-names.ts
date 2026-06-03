import type { PrismaClient } from "@/generated/prisma/client";
import {
  isMentoringSlackChannelName,
  mentorshipPodDisplayNameForPodNumber,
  MENTORSHIP_SLACK_CHANNEL_BY_POD_NUMBER,
  podDisplayNameFromSlackChannel,
} from "@/lib/mentorship-slack-channels";

export type MigratePodDisplayNamesResult = {
  updated: number;
  pods: Array<{ from: string; to: string }>;
};

/** Rename pods stored with full Slack channel names to local display names. */
export async function migratePodDisplayNames(
  prisma: PrismaClient,
): Promise<MigratePodDisplayNamesResult> {
  const existing = await prisma.mentorshipPod.findMany({
    select: { id: true, name: true },
  });

  const renamed: Array<{ from: string; to: string }> = [];
  let updated = 0;

  for (const pod of existing) {
    let targetName: string | null = null;

    if (isMentoringSlackChannelName(pod.name)) {
      targetName = podDisplayNameFromSlackChannel(pod.name);
    } else {
      const podNumber = Object.entries(MENTORSHIP_SLACK_CHANNEL_BY_POD_NUMBER).find(
        ([, slack]) => podDisplayNameFromSlackChannel(slack) === pod.name,
      )?.[0];
      if (podNumber) continue;
    }

    if (!targetName || targetName === pod.name) continue;

    const conflict = await prisma.mentorshipPod.findFirst({
      where: { name: targetName, NOT: { id: pod.id } },
      select: { id: true },
    });
    if (conflict) continue;

    await prisma.mentorshipPod.update({
      where: { id: pod.id },
      data: { name: targetName },
    });
    renamed.push({ from: pod.name, to: targetName });
    updated += 1;
  }

  return { updated, pods: renamed };
}

export function expectedPodDisplayNameForNumber(podNumber: number): string {
  return mentorshipPodDisplayNameForPodNumber(podNumber) ?? `pod-${podNumber}`;
}
