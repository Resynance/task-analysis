import type { PrismaClient } from "@/generated/prisma/client";
import { appendOffboardingReviewAddedUser } from "@/lib/offboarding-review-added-users";
import { loadOffboardingReviewDashboard } from "@/lib/offboarding-review";
import type { OffboardingReviewRoster } from "@/lib/offboarding-review-roster";
import {
  collectSeniorReviewFlagTaskIdsForPerson,
  collectSeniorReviewFlagWriters,
} from "@/lib/senior-review-flags-shared";
import type {
  SeniorReviewFlagReason,
  SeniorReviewFlagRow,
  SeniorReviewFlagStatus,
  SeniorReviewFlagWriterAggregate,
  SeniorReviewFlagsOffboardingImportResult,
  SeniorReviewFlagsOffboardingImportRow,
  SeniorReviewFlagsOffboardingImportSingleResult,
  SeniorReviewFlagsOffboardingImportSkipped,
  SeniorReviewFlagsOffboardingRoster,
  SeniorReviewFlagsSnapshot,
  SeniorReviewFlagImportRole,
} from "@/lib/senior-review-flags-types";
import { loadUserLookupProfiles, type UserLookupProfile } from "@/lib/users-lookup";
import {
  FLEET_RESOLVED_OFFBOARDING_IMPORT_NOTE_SUFFIX,
  enrichUserLookupMapsFromFleet,
  resolveUserLookupProfileFromFleet,
} from "@/lib/resolve-user-lookup-profile-from-fleet";
import { formatSeniorReviewFlagImportBlocks } from "@/lib/offboarding-review-senior-flag-notes";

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

function resolveProfileByIdentity(
  input: { creatorId?: string | null; email?: string | null },
  profileById: Map<string, UserLookupProfile>,
  profileByEmail: Map<string, UserLookupProfile>,
): UserLookupProfile | null {
  const id = input.creatorId?.trim().toLowerCase();
  if (id) {
    const byId = profileById.get(id);
    if (byId) return byId;
  }
  const email = input.email?.trim().toLowerCase();
  if (email) {
    const byEmail = profileByEmail.get(email);
    if (byEmail) return byEmail;
  }
  return null;
}

function withFleetResolvedImportNote(notes: string, resolvedFromFleet: boolean): string {
  if (!resolvedFromFleet) return notes;
  return `${notes}${FLEET_RESOLVED_OFFBOARDING_IMPORT_NOTE_SUFFIX}`;
}

async function resolveImportProfile(input: {
  creatorId?: string | null;
  email?: string | null;
  profileById: Map<string, UserLookupProfile>;
  profileByEmail: Map<string, UserLookupProfile>;
  cookie?: string | null;
}): Promise<{ profile: UserLookupProfile | null; resolvedFromFleet: boolean }> {
  const local = resolveProfileByIdentity(
    { creatorId: input.creatorId, email: input.email },
    input.profileById,
    input.profileByEmail,
  );
  if (local) {
    return { profile: local, resolvedFromFleet: false };
  }

  const cookie = input.cookie?.trim();
  if (!cookie) {
    return { profile: null, resolvedFromFleet: false };
  }

  const fromFleet = await resolveUserLookupProfileFromFleet({
    cookie,
    userId: input.creatorId,
    email: input.email,
  });
  return { profile: fromFleet, resolvedFromFleet: Boolean(fromFleet) };
}

async function resolveWriterImportProfile(
  writer: SeniorReviewFlagWriterAggregate,
  profileById: Map<string, UserLookupProfile>,
  profileByEmail: Map<string, UserLookupProfile>,
  cookie?: string | null,
): Promise<{ profile: UserLookupProfile | null; resolvedFromFleet: boolean }> {
  const local = resolveWriterToProfile(writer, profileById, profileByEmail);
  if (local) {
    return { profile: local, resolvedFromFleet: false };
  }

  return resolveImportProfile({
    creatorId: writer.creatorId,
    email: writer.email,
    profileById,
    profileByEmail,
    cookie,
  });
}

function importRoleFromLabel(roleLabel?: string): SeniorReviewFlagImportRole {
  const label = roleLabel?.trim().toLowerCase() ?? "";
  if (label.includes("qa") && label.includes("flag")) return "qa_flagger";
  return "task_author";
}

const FEEDBACK_FOLLOW_THROUGH_INVESTIGATE_NOTE =
  "Investigate: run feedback follow-through on flagged tasks and recent revision history.";

function formatRelevantTaskIdsForNotes(taskIds: string[]): string | null {
  if (taskIds.length === 0) return null;
  const shown =
    taskIds.length <= 6
      ? taskIds.join(", ")
      : `${taskIds.slice(0, 6).join(", ")} (+${taskIds.length - 6} more)`;
  return `Flagged tasks: ${shown}.`;
}

function formatSeniorReviewFlagDetailsForNotes(flags: SeniorReviewFlagRow[]): string | null {
  return formatSeniorReviewFlagImportBlocks(flags);
}

function flagMatchesReasonFilter(
  flag: SeniorReviewFlagRow,
  reasons?: SeniorReviewFlagReason[],
): boolean {
  if (!reasons || reasons.length === 0) return true;
  return reasons.some((reason) => reason === flag.reason);
}

function collectSeniorReviewFlagsForPerson(
  snapshot: SeniorReviewFlagsSnapshot,
  person: { id?: string | null; email?: string | null },
  statuses: SeniorReviewFlagStatus[],
  role: SeniorReviewFlagImportRole = "task_author",
  reasons?: SeniorReviewFlagReason[],
): SeniorReviewFlagRow[] {
  const id = person.id?.trim().toLowerCase();
  const email = person.email?.trim().toLowerCase();
  if (!id && !email) return [];

  const flags: SeniorReviewFlagRow[] = [];
  for (const status of statuses) {
    for (const flag of snapshot[status].flags) {
      if (!flagMatchesReasonFilter(flag, reasons)) continue;
      const flagPerson = role === "qa_flagger" ? flag.flagger : flag.task.creator;
      const flagPersonId = flagPerson.id?.trim().toLowerCase();
      const flagPersonEmail = flagPerson.email?.trim().toLowerCase();
      const matches =
        (id && flagPersonId === id) || (email && flagPersonEmail === email);
      if (matches) flags.push(flag);
    }
  }
  return flags;
}

function writerHasIgnoresQaFeedbackFlag(writer: SeniorReviewFlagWriterAggregate): boolean {
  return writer.reasonLabels.some((label) =>
    /repeatedly ignores qa feedback/i.test(label),
  );
}

function personHasIgnoresQaFeedbackFlag(
  snapshot: SeniorReviewFlagsSnapshot,
  profile: UserLookupProfile,
  statuses: SeniorReviewFlagStatus[],
): boolean {
  const id = profile.id.trim().toLowerCase();
  const email = profile.email?.trim().toLowerCase();
  for (const status of statuses) {
    for (const flag of snapshot[status].flags) {
      if (flag.reason !== "repeatedly_ignores_qa_feedback") continue;
      const creatorId = flag.task.creator.id?.trim().toLowerCase();
      const creatorEmail = flag.task.creator.email?.trim().toLowerCase();
      if ((creatorId && creatorId === id) || (email && creatorEmail === email)) {
        return true;
      }
    }
  }
  return false;
}

function withFeedbackFollowThroughInvestigateNote(
  notes: string,
  include: boolean,
): string {
  if (!include) return notes;
  return `${notes} ${FEEDBACK_FOLLOW_THROUGH_INVESTIGATE_NOTE}`;
}

function buildImportNotes(
  writer: SeniorReviewFlagWriterAggregate,
  snapshot: SeniorReviewFlagsSnapshot,
  statuses: SeniorReviewFlagStatus[],
  reasons?: SeniorReviewFlagReason[],
): string {
  const statusPart = writer.statuses.join(", ");
  const flags = collectSeniorReviewFlagsForPerson(
    snapshot,
    { id: writer.creatorId, email: writer.email },
    statuses,
    "task_author",
    reasons,
  );
  const flagDetails = formatSeniorReviewFlagDetailsForNotes(flags);
  const taskPart = formatRelevantTaskIdsForNotes(writer.relevantTaskIds);
  const base = [
    `Senior review flags import: ${writer.flagCount} flag${writer.flagCount === 1 ? "" : "s"} (${statusPart}).`,
    flagDetails,
    taskPart,
    `Snapshot ${snapshot.fetchedAtIso}.`,
  ]
    .filter((part): part is string => Boolean(part))
    .join(flagDetails?.includes("\n") ? "\n\n" : " ");
  return withFeedbackFollowThroughInvestigateNote(
    base,
    writerHasIgnoresQaFeedbackFlag(writer),
  );
}

function buildPersonImportNotes(
  snapshot: SeniorReviewFlagsSnapshot,
  roleLabel: string,
  relevantTaskIds: string[],
  person: UserLookupProfile,
  statuses: SeniorReviewFlagStatus[],
  importRole: SeniorReviewFlagImportRole,
  includeFeedbackFollowThroughInvestigate: boolean,
  reasons?: SeniorReviewFlagReason[],
): string {
  const flags = collectSeniorReviewFlagsForPerson(
    snapshot,
    { id: person.id, email: person.email },
    statuses,
    importRole,
    reasons,
  );
  const flagDetails = formatSeniorReviewFlagDetailsForNotes(flags);
  const taskPart = formatRelevantTaskIdsForNotes(relevantTaskIds);
  const base = [
    `Senior review flags import (${roleLabel}).`,
    flagDetails,
    taskPart,
    `Snapshot ${snapshot.fetchedAtIso}.`,
  ]
    .filter((part): part is string => Boolean(part))
    .join(flagDetails?.includes("\n") ? "\n\n" : " ");
  return withFeedbackFollowThroughInvestigateNote(
    base,
    includeFeedbackFollowThroughInvestigate,
  );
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

async function importProfileToRoster(input: {
  profile: UserLookupProfile;
  roster: OffboardingReviewRoster;
  onDashboard: Set<string>;
  notes: string;
  relevantTaskIds: string[];
}): Promise<
  | { kind: "imported"; row: SeniorReviewFlagsOffboardingImportRow }
  | { kind: "already_on_dashboard"; row: SeniorReviewFlagsOffboardingImportRow }
> {
  const { profile } = input;
  const row: SeniorReviewFlagsOffboardingImportRow = {
    userId: profile.id,
    displayName: profile.fullName,
    email: profile.email,
    flagCount: 0,
    relevantTaskIds: input.relevantTaskIds,
  };

  if (input.onDashboard.has(profile.id.toLowerCase())) {
    return { kind: "already_on_dashboard", row };
  }

  await appendOffboardingReviewAddedUser(
    {
      userId: profile.id,
      email: profile.email?.toLowerCase() ?? null,
      displayName: profile.fullName,
      notes: input.notes,
      relevantTaskIds: input.relevantTaskIds,
    },
    input.roster,
  );
  input.onDashboard.add(profile.id.toLowerCase());
  return { kind: "imported", row };
}

async function importWriterAggregate(
  writer: SeniorReviewFlagWriterAggregate,
  snapshot: SeniorReviewFlagsSnapshot,
  roster: OffboardingReviewRoster,
  onDashboard: Set<string>,
  profileById: Map<string, UserLookupProfile>,
  profileByEmail: Map<string, UserLookupProfile>,
  statuses: SeniorReviewFlagStatus[],
  cookie?: string | null,
  reasons?: SeniorReviewFlagReason[],
): Promise<{
  imported: SeniorReviewFlagsOffboardingImportRow[];
  alreadyOnDashboard: SeniorReviewFlagsOffboardingImportRow[];
  skipped: SeniorReviewFlagsOffboardingImportSkipped[];
}> {
  const imported: SeniorReviewFlagsOffboardingImportRow[] = [];
  const alreadyOnDashboard: SeniorReviewFlagsOffboardingImportRow[] = [];
  const skipped: SeniorReviewFlagsOffboardingImportSkipped[] = [];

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

  const { profile, resolvedFromFleet } = await resolveWriterImportProfile(
    writer,
    profileById,
    profileByEmail,
    cookie,
  );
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
    relevantTaskIds: writer.relevantTaskIds,
  };

  if (onDashboard.has(profile.id.toLowerCase())) {
    alreadyOnDashboard.push(row);
    return { imported, alreadyOnDashboard, skipped };
  }

  await appendOffboardingReviewAddedUser(
    {
      userId: profile.id,
      email: profile.email?.toLowerCase() ?? null,
      displayName: profile.fullName,
      notes: withFleetResolvedImportNote(
        buildImportNotes(writer, snapshot, statuses, reasons),
        resolvedFromFleet,
      ),
      relevantTaskIds: writer.relevantTaskIds,
    },
    roster,
  );
  onDashboard.add(profile.id.toLowerCase());
  imported.push(row);
  return { imported, alreadyOnDashboard, skipped };
}

/** Import one Fleet user (by id or email) onto a specific offboarding roster. */
export async function importSeniorReviewFlagPersonToOffboarding(
  prisma: PrismaClient,
  input: {
    snapshot: SeniorReviewFlagsSnapshot;
    roster: SeniorReviewFlagsOffboardingRoster;
    creatorId?: string | null;
    email?: string | null;
    /** Used in notes when the person is not a flagged task author aggregate. */
    roleLabel?: string;
    statuses?: SeniorReviewFlagStatus[];
    cookie?: string | null;
  },
): Promise<SeniorReviewFlagsOffboardingImportSingleResult> {
  const creatorId = input.creatorId?.trim();
  const email = input.email?.trim().toLowerCase();
  if (!creatorId && !email) {
    return { kind: "no_creator_identity" };
  }

  const profiles = loadUserLookupProfiles();
  const profileById = new Map(profiles.map((p) => [p.id.toLowerCase(), p]));
  const profileByEmail = new Map(
    profiles
      .filter((p) => p.email)
      .map((p) => [p.email!.toLowerCase(), p] as const),
  );

  const { profile, resolvedFromFleet } = await resolveImportProfile({
    creatorId,
    email,
    profileById,
    profileByEmail,
    cookie: input.cookie,
  });
  if (!profile) {
    return {
      kind: "not_in_users_json",
      skipped: {
        fullName: null,
        email: email ?? null,
        creatorId: creatorId ?? null,
        flagCount: 0,
        reason: "not_in_users_json",
      },
    };
  }

  const dashboard = await loadOffboardingReviewDashboard(prisma, {
    roster: input.roster,
  });
  const onDashboard = new Set(
    dashboard.users
      .map((user) => user.userId?.toLowerCase())
      .filter((id): id is string => Boolean(id)),
  );

  const statuses = input.statuses ?? DEFAULT_IMPORT_STATUSES;
  const importRole = importRoleFromLabel(input.roleLabel);
  const writers = collectSeniorReviewFlagWriters(input.snapshot, statuses);
  const writer = findWriterAggregate(writers, { creatorId, email });
  const relevantTaskIds = writer
    ? writer.relevantTaskIds
    : collectSeniorReviewFlagTaskIdsForPerson(
        input.snapshot,
        { id: profile.id, email: profile.email },
        importRole,
        statuses,
      );
  const roleLabel =
    input.roleLabel ?? (input.roster === "qa_feedback" ? "QA flagger" : "task author");
  const notes = withFleetResolvedImportNote(
    writer
      ? buildImportNotes({ ...writer, flagCount: writer.flagCount }, input.snapshot, statuses)
      : buildPersonImportNotes(
          input.snapshot,
          roleLabel,
          relevantTaskIds,
          profile,
          statuses,
          importRole,
          personHasIgnoresQaFeedbackFlag(input.snapshot, profile, statuses),
        ),
    resolvedFromFleet,
  );

  const outcome = await importProfileToRoster({
    profile,
    roster: input.roster,
    onDashboard,
    notes,
    relevantTaskIds,
  });

  if (outcome.kind === "already_on_dashboard") {
    return {
      kind: "already_on_dashboard",
      row: {
        ...outcome.row,
        flagCount: writer?.flagCount ?? 0,
        relevantTaskIds,
      },
      roster: input.roster,
    };
  }
  return {
    kind: "imported",
    row: {
      ...outcome.row,
      flagCount: writer?.flagCount ?? 0,
      relevantTaskIds,
    },
    roster: input.roster,
  };
}

export async function importSeniorReviewFlagWriterToOffboarding(
  prisma: PrismaClient,
  input: {
    snapshot: SeniorReviewFlagsSnapshot;
    roster?: SeniorReviewFlagsOffboardingRoster;
    creatorId?: string | null;
    email?: string | null;
    statuses?: SeniorReviewFlagStatus[];
    roleLabel?: string;
    cookie?: string | null;
  },
): Promise<SeniorReviewFlagsOffboardingImportSingleResult> {
  return importSeniorReviewFlagPersonToOffboarding(prisma, {
    snapshot: input.snapshot,
    roster: input.roster ?? "task_writers",
    creatorId: input.creatorId,
    email: input.email,
    statuses: input.statuses,
    roleLabel: input.roleLabel ?? "flagged task author",
    cookie: input.cookie,
  });
}

export async function importSeniorReviewFlagWritersToOffboarding(
  prisma: PrismaClient,
  input: {
    snapshot: SeniorReviewFlagsSnapshot;
    statuses: SeniorReviewFlagStatus[];
    roster?: SeniorReviewFlagsOffboardingRoster;
    reasons?: SeniorReviewFlagReason[];
    cookie?: string | null;
  },
): Promise<SeniorReviewFlagsOffboardingImportResult> {
  const roster = input.roster ?? "task_writers";
  const writers = collectSeniorReviewFlagWriters(input.snapshot, input.statuses, {
    reasons: input.reasons,
  });
  const profiles = loadUserLookupProfiles();
  let profileById = new Map(profiles.map((p) => [p.id.toLowerCase(), p]));
  let profileByEmail = new Map(
    profiles
      .filter((p) => p.email)
      .map((p) => [p.email!.toLowerCase(), p] as const),
  );

  const cookie = input.cookie?.trim();
  if (cookie) {
    const creatorIds = writers
      .map((writer) => writer.creatorId?.trim())
      .filter((id): id is string => Boolean(id));
    const enriched = await enrichUserLookupMapsFromFleet({
      cookie,
      userIds: creatorIds,
      profileById,
      profileByEmail,
    });
    profileById = enriched.profileById;
    profileByEmail = enriched.profileByEmail;
  }

  const dashboard = await loadOffboardingReviewDashboard(prisma, { roster });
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
      roster,
      onDashboard,
      profileById,
      profileByEmail,
      input.statuses,
      cookie,
      input.reasons,
    );
    imported.push(...outcome.imported);
    alreadyOnDashboard.push(...outcome.alreadyOnDashboard);
    skipped.push(...outcome.skipped);
  }

  return { imported, alreadyOnDashboard, skipped };
}
