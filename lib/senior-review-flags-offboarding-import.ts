import type { PrismaClient } from "@/generated/prisma/client";
import { appendOffboardingReviewAddedUser } from "@/lib/offboarding-review-added-users";
import { loadOffboardingReviewDashboard } from "@/lib/offboarding-review";
import { collectSeniorReviewFlagWriters } from "@/lib/senior-review-flags-shared";
import type {
  SeniorReviewFlagStatus,
  SeniorReviewFlagWriterAggregate,
  SeniorReviewFlagsOffboardingImportResult,
  SeniorReviewFlagsOffboardingImportRow,
  SeniorReviewFlagsOffboardingImportSingleResult,
  SeniorReviewFlagsOffboardingImportSkipped,
  SeniorReviewFlagsSnapshot,
} from "@/lib/senior-review-flags-types";
import { loadUserLookupProfiles, type UserLookupProfile } from "@/lib/users-lookup";

export type { SeniorReviewFlagsOffboardingImportResult };

const DEFAULT_IMPORT_STATUSES: SeniorReviewFlagStatus[] = [
  "pending",
  "confirmed",
  "dismissed",
];

function resolveWriterToProfile(
  writer: SeniorReviewFlagWriterAggregate,
  profileById: Map<string, UserLookupProfile>,
  profileByEmail: Map<string, UserLookupProfile>,
): UserLookupProfile | null {
  const id = writer.creatorId?.trim().toLowerCase();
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

function buildImportNotes(
  writer: SeniorReviewFlagWriterAggregate,
  snapshot: SeniorReviewFlagsSnapshot,
): string {
  const statusPart = writer.statuses.join(", ");
  const reasons =
    writer.reasonLabels.length <= 4
      ? writer.reasonLabels.join("; ")
      : `${writer.reasonLabels.slice(0, 4).join("; ")} (+${writer.reasonLabels.length - 4} more)`;
  return [
    `Senior review flags import: ${writer.flagCount} flag${writer.flagCount === 1 ? "" : "s"} (${statusPart}).`,
    `Reasons: ${reasons}.`,
    `Snapshot ${snapshot.fetchedAtIso}.`,
  ].join(" ");
}

function findWriterAggregate(
  writers: SeniorReviewFlagWriterAggregate[],
  input: { creatorId?: string | null; email?: string | null },
): SeniorReviewFlagWriterAggregate | null {
  const creatorId = input.creatorId?.trim().toLowerCase();
  const email = input.email?.trim().toLowerCase();
  if (!creatorId && !email) return null;

  return (
    writers.find((writer) => {
      if (creatorId && writer.creatorId?.trim().toLowerCase() === creatorId) return true;
      if (email && writer.email?.trim().toLowerCase() === email) return true;
      return false;
    }) ?? null
  );
}

function importWriterAggregate(
  writer: SeniorReviewFlagWriterAggregate,
  snapshot: SeniorReviewFlagsSnapshot,
  onDashboard: Set<string>,
  profileById: Map<string, UserLookupProfile>,
  profileByEmail: Map<string, UserLookupProfile>,
): Promise<{
  imported: SeniorReviewFlagsOffboardingImportRow[];
  alreadyOnDashboard: SeniorReviewFlagsOffboardingImportRow[];
  skipped: SeniorReviewFlagsOffboardingImportSkipped[];
}> {
  const imported: SeniorReviewFlagsOffboardingImportRow[] = [];
  const alreadyOnDashboard: SeniorReviewFlagsOffboardingImportRow[] = [];
  const skipped: SeniorReviewFlagsOffboardingImportSkipped[] = [];

  return (async () => {
    if (!writer.creatorId?.trim() && !writer.email?.trim()) {
      skipped.push({
        fullName: writer.fullName,
        email: writer.email,
        creatorId: writer.creatorId,
        flagCount: writer.flagCount,
        reason: "no_creator_identity",
      });
      return { imported, alreadyOnDashboard, skipped };
    }

    const profile = resolveWriterToProfile(writer, profileById, profileByEmail);
    if (!profile) {
      skipped.push({
        fullName: writer.fullName,
        email: writer.email,
        creatorId: writer.creatorId,
        flagCount: writer.flagCount,
        reason: "not_in_users_json",
      });
      return { imported, alreadyOnDashboard, skipped };
    }

    const row: SeniorReviewFlagsOffboardingImportRow = {
      userId: profile.id,
      displayName: profile.fullName,
      email: profile.email,
      flagCount: writer.flagCount,
    };

    if (onDashboard.has(profile.id.toLowerCase())) {
      alreadyOnDashboard.push(row);
      return { imported, alreadyOnDashboard, skipped };
    }

    await appendOffboardingReviewAddedUser({
      userId: profile.id,
      email: profile.email?.toLowerCase() ?? null,
      displayName: profile.fullName,
      notes: buildImportNotes(writer, snapshot),
    });
    onDashboard.add(profile.id.toLowerCase());
    imported.push(row);
    return { imported, alreadyOnDashboard, skipped };
  })();
}

export async function importSeniorReviewFlagWriterToOffboarding(
  prisma: PrismaClient,
  input: {
    snapshot: SeniorReviewFlagsSnapshot;
    creatorId?: string | null;
    email?: string | null;
    statuses?: SeniorReviewFlagStatus[];
  },
): Promise<SeniorReviewFlagsOffboardingImportSingleResult> {
  const creatorId = input.creatorId?.trim();
  const email = input.email?.trim().toLowerCase();
  if (!creatorId && !email) {
    return { kind: "no_creator_identity" };
  }

  const statuses = input.statuses ?? DEFAULT_IMPORT_STATUSES;
  const writers = collectSeniorReviewFlagWriters(input.snapshot, statuses);
  const writer = findWriterAggregate(writers, { creatorId, email });
  if (!writer) {
    return { kind: "writer_not_found" };
  }

  const profiles = loadUserLookupProfiles();
  const profileById = new Map(profiles.map((p) => [p.id.toLowerCase(), p]));
  const profileByEmail = new Map(
    profiles
      .filter((p) => p.email)
      .map((p) => [p.email!.toLowerCase(), p] as const),
  );

  const dashboard = await loadOffboardingReviewDashboard(prisma);
  const onDashboard = new Set(
    dashboard.users
      .map((user) => user.userId?.toLowerCase())
      .filter((id): id is string => Boolean(id)),
  );

  const outcome = await importWriterAggregate(
    writer,
    input.snapshot,
    onDashboard,
    profileById,
    profileByEmail,
  );

  if (outcome.skipped.length > 0) {
    const skipped = outcome.skipped[0]!;
    if (skipped.reason === "no_creator_identity") {
      return { kind: "no_creator_identity" };
    }
    return { kind: "not_in_users_json", skipped };
  }
  if (outcome.alreadyOnDashboard.length > 0) {
    return { kind: "already_on_dashboard", row: outcome.alreadyOnDashboard[0]! };
  }
  if (outcome.imported.length > 0) {
    return { kind: "imported", row: outcome.imported[0]! };
  }
  return { kind: "writer_not_found" };
}

export async function importSeniorReviewFlagWritersToOffboarding(
  prisma: PrismaClient,
  input: {
    snapshot: SeniorReviewFlagsSnapshot;
    statuses: SeniorReviewFlagStatus[];
  },
): Promise<SeniorReviewFlagsOffboardingImportResult> {
  const writers = collectSeniorReviewFlagWriters(input.snapshot, input.statuses);
  const profiles = loadUserLookupProfiles();
  const profileById = new Map(profiles.map((p) => [p.id.toLowerCase(), p]));
  const profileByEmail = new Map(
    profiles
      .filter((p) => p.email)
      .map((p) => [p.email!.toLowerCase(), p] as const),
  );

  const dashboard = await loadOffboardingReviewDashboard(prisma);
  const onDashboard = new Set(
    dashboard.users
      .map((user) => user.userId?.toLowerCase())
      .filter((id): id is string => Boolean(id)),
  );

  const imported: SeniorReviewFlagsOffboardingImportRow[] = [];
  const alreadyOnDashboard: SeniorReviewFlagsOffboardingImportRow[] = [];
  const skipped: SeniorReviewFlagsOffboardingImportSkipped[] = [];

  for (const writer of writers) {
    const outcome = await importWriterAggregate(
      writer,
      input.snapshot,
      onDashboard,
      profileById,
      profileByEmail,
    );
    imported.push(...outcome.imported);
    alreadyOnDashboard.push(...outcome.alreadyOnDashboard);
    skipped.push(...outcome.skipped);
  }

  return { imported, alreadyOnDashboard, skipped };
}
