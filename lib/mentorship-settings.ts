import type { PrismaClient } from "@/generated/prisma/client";

export const MENTORSHIP_SETTINGS_ID = "default";

export type MentorshipSettingsSnapshot = {
  autoResolveFleetDisplayNames: boolean;
};

export async function getMentorshipSettings(
  prisma: PrismaClient,
): Promise<MentorshipSettingsSnapshot> {
  const row = await prisma.mentorshipSettings.findUnique({
    where: { id: MENTORSHIP_SETTINGS_ID },
  });
  return {
    autoResolveFleetDisplayNames: row?.autoResolveFleetDisplayNames ?? false,
  };
}

export async function upsertMentorshipSettings(
  prisma: PrismaClient,
  input: MentorshipSettingsSnapshot,
): Promise<MentorshipSettingsSnapshot> {
  const row = await prisma.mentorshipSettings.upsert({
    where: { id: MENTORSHIP_SETTINGS_ID },
    create: {
      id: MENTORSHIP_SETTINGS_ID,
      autoResolveFleetDisplayNames: input.autoResolveFleetDisplayNames,
    },
    update: {
      autoResolveFleetDisplayNames: input.autoResolveFleetDisplayNames,
    },
  });
  return {
    autoResolveFleetDisplayNames: row.autoResolveFleetDisplayNames,
  };
}
