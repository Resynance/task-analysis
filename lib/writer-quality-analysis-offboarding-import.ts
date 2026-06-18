import type { PrismaClient } from "@/generated/prisma/client";
import { appendOffboardingReviewAddedUser } from "@/lib/offboarding-review-added-users";
import { loadOffboardingReviewDashboard } from "@/lib/offboarding-review";
import { uniqueRelevantTaskIds } from "@/lib/offboarding-review-flagged-authenticity-tasks";
import { loadUserLookupProfiles, type UserLookupProfile } from "@/lib/users-lookup";
import type { WriterQualityFlaggedWriter } from "@/lib/writer-quality-analysis-types";

export type WriterQualityOffboardingImportResult =
  | {
      kind: "imported";
      userId: string;
      displayName: string;
      email: string | null;
      relevantTaskIds: string[];
    }
  | {
      kind: "already_on_dashboard";
      userId: string;
      displayName: string;
      email: string | null;
      relevantTaskIds: string[];
    }
  | { kind: "not_in_users_json"; displayLabel: string; email: string | null }
  | { kind: "no_identity" };

function resolveWriterProfile(
  writer: WriterQualityFlaggedWriter,
  profileById: Map<string, UserLookupProfile>,
  profileByEmail: Map<string, UserLookupProfile>,
): UserLookupProfile | null {
  const id = writer.userId?.trim().toLowerCase();
  if (id) {
    const byId = profileById.get(id);
    if (byId) return byId;
  }
  const email = writer.email?.trim().toLowerCase();
  if (email) {
    const byEmail = profileByEmail.get(email);
    if (byEmail) return byEmail;
  }
  return null;
}

function formatRelevantTaskIdsForNotes(taskIds: string[]): string | null {
  if (taskIds.length === 0) return null;
  const shown =
    taskIds.length <= 6
      ? taskIds.join(", ")
      : `${taskIds.slice(0, 6).join(", ")} (+${taskIds.length - 6} more)`;
  return `Recent tasks: ${shown}.`;
}

function buildImportNotes(
  writer: WriterQualityFlaggedWriter,
  input: { channelName: string; windowDays: number },
): string {
  const latest = writer.latestFlagIso
    ? ` Latest alert ${writer.latestFlagIso}.`
    : "";
  const excerpt = writer.flagEvents[0]?.textExcerpt?.trim();
  const excerptPart = excerpt
    ? ` Alert excerpt: ${excerpt.length <= 160 ? excerpt : `${excerpt.slice(0, 157)}…`}.`
    : "";
  const taskPart = formatRelevantTaskIdsForNotes(
    relevantTaskIdsFromWriter(writer),
  );
  return [
    `Writer quality alerts import: ${writer.flagCount} alert${writer.flagCount === 1 ? "" : "s"} in #${input.channelName} (past ${input.windowDays} days).`,
    taskPart,
    excerptPart,
    latest,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" ");
}

export function relevantTaskIdsFromWriter(
  writer: WriterQualityFlaggedWriter,
): string[] {
  return uniqueRelevantTaskIds(
    writer.tasksLast7Days
      .map((task) => task.sourceKey?.trim() || task.id.trim())
      .filter(Boolean),
  );
}

export async function importWriterQualityFlaggedWriterToOffboarding(
  prisma: PrismaClient,
  input: {
    writer: WriterQualityFlaggedWriter;
    channelName: string;
    windowDays: number;
  },
): Promise<WriterQualityOffboardingImportResult> {
  const writer = input.writer;
  if (!writer.userId?.trim() && !writer.email?.trim()) {
    return { kind: "no_identity" };
  }

  const profiles = loadUserLookupProfiles();
  const profileById = new Map(profiles.map((p) => [p.id.toLowerCase(), p]));
  const profileByEmail = new Map(
    profiles
      .filter((p) => p.email)
      .map((p) => [p.email!.toLowerCase(), p] as const),
  );

  const profile = resolveWriterProfile(writer, profileById, profileByEmail);
  if (!profile) {
    return {
      kind: "not_in_users_json",
      displayLabel: writer.displayLabel,
      email: writer.email,
    };
  }

  const relevantTaskIds = relevantTaskIdsFromWriter(writer);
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
      notes: buildImportNotes(writer, {
        channelName: input.channelName,
        windowDays: input.windowDays,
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
