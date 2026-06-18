import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import type { AiDetectionOffboardingImportResult } from "@/lib/ai-detection-offboarding-client";
import { appendOffboardingReviewAddedUser } from "@/lib/offboarding-review-added-users";
import { loadOffboardingReviewDashboard } from "@/lib/offboarding-review";
import { uniqueRelevantTaskIds } from "@/lib/offboarding-review-flagged-authenticity-tasks";
import { loadUserLookupProfiles, type UserLookupProfile } from "@/lib/users-lookup";

export type { AiDetectionOffboardingImportResult } from "@/lib/ai-detection-offboarding-client";

function resolveAuthorProfile(
  input: {
    authorUserId: string | null;
    authorEmail: string | null;
  },
  profileById: Map<string, UserLookupProfile>,
  profileByEmail: Map<string, UserLookupProfile>,
): UserLookupProfile | null {
  const id = input.authorUserId?.trim().toLowerCase();
  if (id) {
    const byId = profileById.get(id);
    if (byId) return byId;
  }
  const email = input.authorEmail?.trim().toLowerCase();
  if (email) {
    const byEmail = profileByEmail.get(email);
    if (byEmail) return byEmail;
  }
  return null;
}

function buildImportNotes(input: {
  projectLabel: string;
  envLabel: string;
  windowDays: number;
  taskCount: number;
  highRiskCount: number;
}): string {
  return [
    `AI detection import: ${input.taskCount} production task${input.taskCount === 1 ? "" : "s"} in ${input.projectLabel} (${input.envLabel}) over the past ${input.windowDays} days.`,
    input.highRiskCount > 0
      ? `${input.highRiskCount} task${input.highRiskCount === 1 ? "" : "s"} scored high AI-generation risk.`
      : null,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" ");
}

export async function importAiDetectionAuthorToOffboarding(
  prisma: PrismaClient,
  input: {
    authorUserId: string | null;
    authorEmail: string | null;
    authorLabel: string;
    projectLabel: string;
    envLabel: string;
    windowDays: number;
    relevantTaskIds: string[];
    highRiskCount: number;
  },
): Promise<AiDetectionOffboardingImportResult> {
  if (!input.authorUserId?.trim() && !input.authorEmail?.trim()) {
    return { kind: "no_identity" };
  }

  const profiles = loadUserLookupProfiles();
  const profileById = new Map(profiles.map((profile) => [profile.id.toLowerCase(), profile]));
  const profileByEmail = new Map(
    profiles
      .filter((profile) => profile.email)
      .map((profile) => [profile.email!.toLowerCase(), profile] as const),
  );

  const profile = resolveAuthorProfile(input, profileById, profileByEmail);
  if (!profile) {
    return {
      kind: "not_in_users_json",
      displayLabel: input.authorLabel,
      email: input.authorEmail,
    };
  }

  const relevantTaskIds = uniqueRelevantTaskIds(input.relevantTaskIds);
  const dashboard = await loadOffboardingReviewDashboard(prisma, {
    roster: "task_writers",
  });
  const onDashboard = dashboard.users.some(
    (user) => user.userId?.toLowerCase() === profile.id.toLowerCase(),
  );

  if (onDashboard) {
    return {
      kind: "already_on_dashboard",
      userId: profile.id,
      displayName: profile.fullName,
      email: profile.email,
      relevantTaskIds,
    };
  }

  await appendOffboardingReviewAddedUser(
    {
      userId: profile.id,
      email: profile.email?.toLowerCase() ?? null,
      displayName: profile.fullName,
      notes: buildImportNotes({
        projectLabel: input.projectLabel,
        envLabel: input.envLabel,
        windowDays: input.windowDays,
        taskCount: relevantTaskIds.length,
        highRiskCount: input.highRiskCount,
      }),
      relevantTaskIds,
    },
    "task_writers",
  );

  return {
    kind: "imported",
    userId: profile.id,
    displayName: profile.fullName,
    email: profile.email,
    relevantTaskIds,
  };
}
