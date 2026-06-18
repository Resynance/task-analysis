import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PrismaClient } from "@/generated/prisma/client";
import { parseCsvToRows, normalizeCsvHeader } from "@/lib/dataset/csv-rfc4180";
import { fetchFleetExpertBasicInfo } from "@/lib/fleet-expert-basic-info";
import { parseFleetExpertProfileUrl } from "@/lib/fleet-expert-profile-url";
import { fetchPromptLibraryMeta } from "@/lib/prompt-library-page";
import { analyzeOffboardingAuthenticityWithPangram } from "@/lib/offboarding-review-pangram-authenticity";
import { resolveOffboardingReportRelevantTaskIds } from "@/lib/offboarding-review-report-task-ids";
import { summarizeOffboardingAuthenticity } from "@/lib/offboarding-review-authenticity-summary";
import { OFFBOARDING_AUTHENTICITY_HIGH_PROBABILITY_SCORE } from "@/lib/offboarding-review-authenticity-pdf";
import {
  buildOffboardingSimilarityPdfInput,
  saveOffboardingSimilarityPdfReport,
} from "@/lib/offboarding-review-similarity-pdf-store";
import { runOffboardingSimilarityAnalysis } from "@/lib/offboarding-review-similarity";
import {
  loadOffboardingExpertTaskStatsByUserId,
  saveOffboardingExpertTaskStatsForUser,
} from "@/lib/offboarding-review-expert-task-stats-store";
import { fetchFleetExpertTaskStats } from "@/lib/fleet-expert-task-stats";
import { fetchFleetExpertFirstDraftAhtByEnvironmentForUser } from "@/lib/fleet-expert-first-draft-aht-supabase";
import { overallFirstDraftAhtSeconds } from "@/lib/fleet-expert-first-draft-aht";
import { loadOffboardingFleetFeedbackFile } from "@/lib/offboarding-review-fleet-feedback";
import { loadOffboardingQaFeedbackConflictsAnalysis } from "@/lib/offboarding-qa-feedback-conflicts-store";
import { offboardingQaFeedbackConflictsSnapshotFromAnalysis } from "@/lib/offboarding-qa-feedback-conflicts-snapshot";
import {
  getOffboardingReviewCsvAbsolutePath,
  type OffboardingReviewRoster,
} from "@/lib/offboarding-review-roster";
import { searchFleetTeamProfiles } from "@/lib/fleet-profiles-lookup";
import { loadOffboardingFleetProfileCacheMap } from "@/lib/offboarding-review-fleet-profile-cache";
import { loadUserLookupProfiles } from "@/lib/users-lookup";
import {
  appendOffboardingReviewAddedUser,
  loadOffboardingReviewAddedUsers,
} from "@/lib/offboarding-review-added-users";
import { enrichOffboardingAddedUsersWithFlagTaskIds } from "@/lib/offboarding-review-flag-task-ids";
import {
  isOffboardingReviewUserRemoved,
  loadOffboardingReviewRemovedUsers,
} from "@/lib/offboarding-review-removed-users";
import {
  emptyOffboardingFeedbackFollowThroughSnapshot,
  offboardingFeedbackFollowThroughSnapshotFromAnalysis,
} from "@/lib/offboarding-review-feedback-follow-through-snapshot";
import {
  emptyOffboardingHighRejectionSnapshot,
  offboardingHighRejectionSnapshotFromReport,
} from "@/lib/offboarding-review-high-rejection-snapshot";
import { loadOffboardingHighRejectionReport } from "@/lib/offboarding-review-high-rejection-store";
import { loadOffboardingRecentTasksFeedbackAnalysis } from "@/lib/offboarding-recent-tasks-feedback-analysis-store";
import {
  loadOffboardingReviewUserStatuses,
  offboardingUserStatusStorageKey,
  upsertOffboardingReviewUserStatus,
} from "@/lib/offboarding-review-user-statuses";
import { loadOffboardingReviewUserNotes } from "@/lib/offboarding-review-user-notes";
import {
  buildOffboardingTemplatingPdfInput,
  saveOffboardingTemplatingPdfReport,
} from "@/lib/offboarding-review-templating-pdf-store";
import {
  buildOffboardingTemplatingSnapshot,
  runOffboardingTemplatingAnalysis,
} from "@/lib/offboarding-review-templating";
import {
  resolveOffboardingReviewWorkflowStatus,
  type OffboardingReviewUserStatusRecord,
  type OffboardingReviewWorkflowStatus,
} from "@/lib/offboarding-review-workflow-status";
import {
  lookupOffboardingReviewUsers,
  resolveOffboardingReviewUserQuery,
} from "@/lib/offboarding-review-user-lookup";
import {
  applyOffboardingFleetProfileIdentity,
  OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS,
  offboardingPersonDedupeKey,
  offboardingPrimaryAuthenticitySnapshot,
  type OffboardingReviewExpertTaskStatsSnapshot,
  type OffboardingReviewPerson,
  type OffboardingReviewProvidedFeedbackSnapshot,
  type OffboardingReviewResultSnapshot,
  type OffboardingReviewSlackThreadSnapshot,
  type OffboardingReviewUserLookupMatch,
} from "@/lib/offboarding-review-shared";
import {
  emptyOffboardingSlackReactionFlagSummary,
} from "@/lib/offboarding-review-slack-reaction-flags";
import { slackThreadTsToIso } from "@/lib/offboarding-review-thread-action";

export {
  OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS,
  OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS,
  filterOffboardingReviewUsers,
  offboardingPersonDedupeKey,
  offboardingPrimaryAuthenticitySnapshot,
  type OffboardingReviewAuthenticitySnapshot,
  type OffboardingReviewPerson,
  type OffboardingReviewResultSnapshot,
  type OffboardingReviewSimilaritySnapshot,
  type OffboardingReviewUserLookupMatch,
} from "@/lib/offboarding-review-shared";

export {
  lookupOffboardingReviewUsers,
  resolveOffboardingReviewUserQuery,
} from "@/lib/offboarding-review-user-lookup";

export {
  upsertOffboardingReviewUserStatus,
} from "@/lib/offboarding-review-user-statuses";

export { removeOffboardingReviewUserFromDashboard } from "@/lib/offboarding-review-remove-user";

const OFFBOARDING_REVIEW_RESULTS_RELATIVE_DEFAULT =
  "projects/offboarding-review/results.json";
type OffboardingReviewResultsFile = {
  updatedAtIso: string;
  byUserKey: Record<string, OffboardingReviewResultSnapshot>;
};

function normalizeCsvValue(raw: string | undefined): string | null {
  const v = (raw ?? "").trim();
  return v.length > 0 ? v : null;
}

function normalizeKey(raw: string): string {
  return normalizeCsvHeader(raw.replace(/^\uFEFF/, "")).replace(/[^a-z0-9_]/g, "_");
}

function splitTaskIds(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,;\n]+/g)
    .map((part) => part.trim())
    .filter((part) => part.startsWith("task_") || /\/tasks\//.test(part));
}

function defaultResultSnapshot(): OffboardingReviewResultSnapshot {
  const emptyAuthenticity: OffboardingReviewResultSnapshot["authenticity"] = {
    status: "not_run",
    checkedAtIso: null,
    taskCount: 0,
    highRiskCount: 0,
    maxAiScore: null,
    error: null,
  };
  return {
    authenticity: { ...emptyAuthenticity },
    extendedAuthenticity: { ...emptyAuthenticity },
    pangramWriterAuthenticity: { ...emptyAuthenticity },
    similarity: {
      status: "not_run",
      checkedAtIso: null,
      pairCount: 0,
      maxOverlapPercent: null,
      comparedTaskCount: 0,
      error: null,
    },
    templating: {
      status: "not_run",
      checkedAtIso: null,
      taskCount: 0,
      suspectedTaskCount: 0,
      templateGroupCount: 0,
      maxTemplateGroupSize: null,
      maxPairwiseOverlapPercent: null,
      error: null,
    },
    slackThread: {
      status: "not_run",
      checkedAtIso: null,
      threadUrl: null,
      threadTs: null,
      threadCreatedAtIso: null,
      previewText: null,
      matchCount: 0,
      reactionFlags: emptyOffboardingSlackReactionFlagSummary(),
      error: null,
    },
  };
}

function normalizeSlackThreadSnapshot(
  slack: Partial<OffboardingReviewSlackThreadSnapshot> | undefined,
  defaults: OffboardingReviewSlackThreadSnapshot,
): OffboardingReviewSlackThreadSnapshot {
  const merged = { ...defaults, ...slack };
  const threadCreatedAtIso =
    merged.threadCreatedAtIso?.trim() ||
    slackThreadTsToIso(merged.threadTs) ||
    null;
  return {
    ...merged,
    threadCreatedAtIso,
    reactionFlags: merged.reactionFlags ?? emptyOffboardingSlackReactionFlagSummary(),
  };
}

function normalizeResultSnapshot(
  snapshot: Partial<OffboardingReviewResultSnapshot> | undefined,
): OffboardingReviewResultSnapshot {
  const defaults = defaultResultSnapshot();
  if (!snapshot) return defaults;
  const merged: OffboardingReviewResultSnapshot = {
    authenticity: { ...defaults.authenticity, ...snapshot.authenticity },
    extendedAuthenticity: {
      ...defaults.extendedAuthenticity,
      ...snapshot.extendedAuthenticity,
    },
    pangramWriterAuthenticity: {
      ...defaults.pangramWriterAuthenticity,
      ...snapshot.pangramWriterAuthenticity,
    },
    similarity: { ...defaults.similarity, ...snapshot.similarity },
    templating: { ...defaults.templating, ...snapshot.templating },
    slackThread: normalizeSlackThreadSnapshot(snapshot.slackThread, defaults.slackThread),
  };
  return {
    ...merged,
    authenticity: offboardingPrimaryAuthenticitySnapshot(merged),
  };
}

export { getOffboardingReviewCsvAbsolutePath } from "@/lib/offboarding-review-roster";

function getOffboardingResultsAbsolutePath(): string {
  const configured = (process.env.TASK_ANALYSIS_OFFBOARDING_REVIEW_RESULTS ?? "").trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.join(process.cwd(), configured);
  }
  return path.join(
    process.cwd(),
    ...OFFBOARDING_REVIEW_RESULTS_RELATIVE_DEFAULT.split("/"),
  );
}

function resultSnapshotKey(userId: string | null, email: string | null): string | null {
  if (userId?.trim()) return `id:${userId.trim().toLowerCase()}`;
  if (email?.trim()) return `email:${email.trim().toLowerCase()}`;
  return null;
}

export function offboardingSnapshotKey(
  userId: string | null,
  email: string | null,
): string | null {
  return resultSnapshotKey(userId, email);
}

function readResultsSnapshotFile(): OffboardingReviewResultsFile {
  const file = getOffboardingResultsAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<OffboardingReviewResultsFile>;
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      byUserKey:
        parsed.byUserKey && typeof parsed.byUserKey === "object" ? parsed.byUserKey : {},
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
}

async function writeResultsSnapshotFile(content: OffboardingReviewResultsFile): Promise<void> {
  const file = getOffboardingResultsAbsolutePath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(content, null, 2)}\n`, "utf8");
}

export function loadOffboardingResultSnapshots(): Record<
  string,
  OffboardingReviewResultSnapshot
> {
  return readResultsSnapshotFile().byUserKey;
}

export function loadOffboardingResultSnapshotForUser(input: {
  userId: string;
  email: string | null;
}): OffboardingReviewResultSnapshot {
  const key = resultSnapshotKey(input.userId, input.email);
  if (!key) return defaultResultSnapshot();
  return normalizeResultSnapshot(readResultsSnapshotFile().byUserKey[key]);
}

export async function upsertOffboardingResultSnapshot(
  input: {
    userId: string | null;
    email: string | null;
  },
  updater: (
    previous: OffboardingReviewResultSnapshot,
  ) => OffboardingReviewResultSnapshot,
): Promise<OffboardingReviewResultSnapshot> {
  const key = resultSnapshotKey(input.userId, input.email);
  const previous = key
    ? normalizeResultSnapshot(readResultsSnapshotFile().byUserKey[key])
    : defaultResultSnapshot();
  const next = updater(previous);
  if (!key) return next;
  const file = readResultsSnapshotFile();
  file.byUserKey[key] = next;
  file.updatedAtIso = new Date().toISOString();
  await writeResultsSnapshotFile(file);
  return next;
}

export type OffboardingReviewLoadResult = {
  csvPath: string;
  csvExists: boolean;
  roster: OffboardingReviewRoster;
  users: OffboardingReviewPerson[];
  manualUserCount: number;
};

type PromptStats = { count: number; latestIso: string | null };

async function buildPromptStatsByUserId(
  prisma: PrismaClient,
): Promise<Map<string, PromptStats>> {
  const promptStatsByUserId = new Map<string, PromptStats>();
  const promptMeta = await fetchPromptLibraryMeta(prisma);
  for (const row of promptMeta) {
    const createdByRaw =
      row.extra && typeof row.extra === "object" && !Array.isArray(row.extra)
        ? (row.extra as { created_by?: unknown }).created_by
        : null;
    const createdBy =
      typeof createdByRaw === "string" && createdByRaw.trim()
        ? createdByRaw.trim().toLowerCase()
        : null;
    if (!createdBy) continue;
    const createdIso = row.sourceCreated?.toISOString() ?? row.createdAt.toISOString();
    const stat = promptStatsByUserId.get(createdBy);
    if (!stat) {
      promptStatsByUserId.set(createdBy, { count: 1, latestIso: createdIso });
      continue;
    }
    stat.count += 1;
    if (!stat.latestIso || Date.parse(createdIso) > Date.parse(stat.latestIso)) {
      stat.latestIso = createdIso;
    }
  }
  return promptStatsByUserId;
}

function buildOffboardingPerson(input: {
  id: string;
  csvName: string | null;
  csvEmail: string | null;
  userId: string | null;
  matchedDisplayName: string | null;
  conclusion: string | null;
  source: string | null;
  notes: string | null;
  relevantTaskIds: string[];
  promptStats?: PromptStats;
  expertTaskStats?: OffboardingReviewExpertTaskStatsSnapshot;
  snapshotFile: OffboardingReviewResultsFile;
  addedManually?: boolean;
  statusByUserKey: Record<string, OffboardingReviewUserStatusRecord>;
  notesByUserKey: Record<string, string | null>;
}): OffboardingReviewPerson {
  const resultKey = resultSnapshotKey(input.userId, input.csvEmail);
  const statusKey = offboardingUserStatusStorageKey({
    userId: input.userId,
    csvEmail: input.csvEmail,
    rowId: input.id,
  });
  const savedRecord = input.statusByUserKey[statusKey] ?? null;
  const notesOverride = input.notesByUserKey[statusKey];
  const notes = notesOverride !== undefined ? notesOverride : input.notes;
  const workflowStatus = resolveOffboardingReviewWorkflowStatus({
    savedStatus: savedRecord?.status ?? null,
    conclusion: input.conclusion,
    source: input.source,
    notes,
  });
  const monitoringStartedAtIso =
    workflowStatus === "monitoring" ? savedRecord?.monitoringStartedAtIso ?? null : null;
  const recheckAtIso =
    workflowStatus === "monitoring" ? savedRecord?.recheckAtIso ?? null : null;
  return {
    id: input.id,
    csvName: input.csvName,
    csvEmail: input.csvEmail,
    conclusion: input.conclusion,
    source: input.source,
    notes,
    relevantTaskIds: input.relevantTaskIds,
    userId: input.userId,
    matchedDisplayName: input.matchedDisplayName,
    promptCount: input.promptStats?.count ?? 0,
    latestPromptCreatedAtIso: input.promptStats?.latestIso ?? null,
    expertTaskStats: input.expertTaskStats ?? emptyExpertTaskStatsSnapshot(),
    providedFeedback: providedFeedbackSnapshotFromFleetFile(input.userId),
    qaFeedbackConflicts: qaFeedbackConflictsSnapshotFromUser(input.userId, input.csvEmail),
    feedbackFollowThrough: feedbackFollowThroughSnapshotFromUser(
      input.userId,
      input.csvEmail,
    ),
    highRejectionReport: highRejectionSnapshotFromUser(input.userId, input.csvEmail),
    results:
      normalizeResultSnapshot(
        resultKey ? input.snapshotFile.byUserKey[resultKey] : undefined,
      ),
    addedManually: input.addedManually,
    workflowStatus,
    monitoringStartedAtIso,
    recheckAtIso,
  };
}

function emptyExpertTaskStatsSnapshot(): OffboardingReviewExpertTaskStatsSnapshot {
  return {
    avgCreationTimeSeconds: null,
    fetchedAtIso: null,
    totalSubmissions: null,
    tasksCompleted: null,
    acceptanceRate: null,
    firstDraftAhtByEnvironment: [],
  };
}

function providedFeedbackSnapshotFromFleetFile(
  userId: string | null,
): OffboardingReviewProvidedFeedbackSnapshot | null {
  if (!userId) return null;
  const file = loadOffboardingFleetFeedbackFile(userId);
  if (!file) return null;
  return {
    fetchedAtIso: file.fetchedAtIso,
    feedbackCount: file.feedbackCount,
    ingestedCount: file.ingestedCount,
    missingCount: file.missingCount,
    approvedCount: file.approvedCount,
    rejectedCount: file.rejectedCount,
  };
}

function qaFeedbackConflictsSnapshotFromUser(
  userId: string | null,
  csvEmail: string | null,
) {
  if (!userId) {
    return offboardingQaFeedbackConflictsSnapshotFromAnalysis(null);
  }
  return offboardingQaFeedbackConflictsSnapshotFromAnalysis(
    loadOffboardingQaFeedbackConflictsAnalysis({ userId, email: csvEmail }),
  );
}

function feedbackFollowThroughSnapshotFromUser(
  userId: string | null,
  csvEmail: string | null,
) {
  if (!userId) return emptyOffboardingFeedbackFollowThroughSnapshot();
  return offboardingFeedbackFollowThroughSnapshotFromAnalysis(
    loadOffboardingRecentTasksFeedbackAnalysis({ userId, email: csvEmail }),
  );
}

function highRejectionSnapshotFromUser(userId: string | null, csvEmail: string | null) {
  if (!userId) return emptyOffboardingHighRejectionSnapshot();
  return offboardingHighRejectionSnapshotFromReport(
    loadOffboardingHighRejectionReport({ userId, email: csvEmail }),
  );
}

function expertTaskStatsSnapshotFromRecord(
  record: ReturnType<typeof loadOffboardingExpertTaskStatsByUserId>[string] | undefined,
): OffboardingReviewExpertTaskStatsSnapshot {
  if (!record) return emptyExpertTaskStatsSnapshot();
  return {
    avgCreationTimeSeconds: record.avgCreationTimeSeconds,
    fetchedAtIso: record.fetchedAtIso,
    totalSubmissions: record.totalSubmissions,
    tasksCompleted: record.tasksCompleted,
    acceptanceRate: record.acceptanceRate,
    firstDraftAhtByEnvironment: record.firstDraftAhtByEnvironment ?? [],
  };
}

export async function refreshOffboardingExpertTaskStatsForUser(input: {
  cookie: string;
  userId: string;
}): Promise<OffboardingReviewExpertTaskStatsSnapshot> {
  const stats = await fetchFleetExpertTaskStats(input);

  let firstDraftAhtByEnvironment = stats.firstDraftAhtByEnvironment ?? [];
  if (firstDraftAhtByEnvironment.length === 0) {
    try {
      firstDraftAhtByEnvironment = await fetchFleetExpertFirstDraftAhtByEnvironmentForUser(
        input,
      );
    } catch {
      /* first-draft breakdown is best-effort */
    }
  }

  const firstDraftAvg = overallFirstDraftAhtSeconds(firstDraftAhtByEnvironment);
  const mergedStats = {
    ...stats,
    firstDraftAhtByEnvironment,
    avgCreationTimeSeconds: firstDraftAvg ?? stats.avgCreationTimeSeconds,
  };

  const saved = await saveOffboardingExpertTaskStatsForUser(input.userId, mergedStats);
  return expertTaskStatsSnapshotFromRecord(saved);
}

function mergePerson(
  map: Map<string, OffboardingReviewPerson>,
  person: OffboardingReviewPerson,
): void {
  const key = offboardingPersonDedupeKey(person);
  if (map.has(key)) return;
  map.set(key, person);
}

export function searchOffboardingReviewUsers(
  query: string,
): OffboardingReviewUserLookupMatch[] {
  return lookupOffboardingReviewUsers(query, loadUserLookupProfiles());
}

function mergeOffboardingReviewUserLookupMatches(
  local: OffboardingReviewUserLookupMatch[],
  fleet: OffboardingReviewUserLookupMatch[],
  limit = 15,
): OffboardingReviewUserLookupMatch[] {
  const merged = new Map<string, OffboardingReviewUserLookupMatch>();
  for (const match of [...local, ...fleet]) {
    const key = match.userId.toLowerCase();
    if (!merged.has(key)) {
      merged.set(key, match);
    }
  }
  return [...merged.values()].slice(0, limit);
}

export async function searchOffboardingReviewUsersWithFleet(
  query: string,
  cookie: string,
): Promise<OffboardingReviewUserLookupMatch[]> {
  const local = searchOffboardingReviewUsers(query);
  try {
    const fleetProfiles = await searchFleetTeamProfiles({ cookie, query });
    const fleet = fleetProfiles.map((profile) => ({
      userId: profile.userId,
      displayName: profile.fullName,
      email: profile.email,
      source: "fleet" as const,
    }));
    return mergeOffboardingReviewUserLookupMatches(local, fleet);
  } catch {
    return local;
  }
}

export async function addOffboardingReviewUser(
  prisma: PrismaClient,
  input: {
    userId: string;
    notes?: string | null;
    roster?: OffboardingReviewRoster;
    displayName?: string | null;
    email?: string | null;
  },
): Promise<{ person: OffboardingReviewPerson; alreadyOnDashboard: boolean }> {
  const roster = input.roster ?? "task_writers";
  const profiles = loadUserLookupProfiles();
  const profile = profiles.find(
    (row) => row.id.toLowerCase() === input.userId.trim().toLowerCase(),
  );
  if (!profile && !input.displayName?.trim()) {
    throw new Error("User not found in users.json — cannot add to offboarding review.");
  }

  const userId = profile?.id ?? input.userId.trim();
  const displayName = profile?.fullName ?? input.displayName!.trim();
  const email = profile?.email?.toLowerCase() ?? input.email?.trim().toLowerCase() ?? null;

  const dashboard = await loadOffboardingReviewDashboard(prisma, { roster });
  const dedupeKey = offboardingPersonDedupeKey({
    id: "probe",
    csvName: null,
    csvEmail: email,
    userId,
    matchedDisplayName: displayName,
    conclusion: null,
    source: null,
    notes: null,
    relevantTaskIds: [],
    promptCount: 0,
    latestPromptCreatedAtIso: null,
    expertTaskStats: emptyExpertTaskStatsSnapshot(),
    providedFeedback: null,
    qaFeedbackConflicts: offboardingQaFeedbackConflictsSnapshotFromAnalysis(null),
    feedbackFollowThrough: emptyOffboardingFeedbackFollowThroughSnapshot(),
    highRejectionReport: emptyOffboardingHighRejectionSnapshot(),
    results: defaultResultSnapshot(),
    workflowStatus: "pending",
    monitoringStartedAtIso: null,
    recheckAtIso: null,
  });
  const existing = dashboard.users.find(
    (user) => offboardingPersonDedupeKey(user) === dedupeKey,
  );
  if (existing) {
    return { person: existing, alreadyOnDashboard: true };
  }

  await appendOffboardingReviewAddedUser(
    {
      userId,
      email,
      displayName,
      notes: input.notes ?? null,
    },
    roster,
  );

  const refreshed = await loadOffboardingReviewDashboard(prisma, { roster });
  const person = refreshed.users.find(
    (user) => offboardingPersonDedupeKey(user) === dedupeKey,
  );
  if (!person) {
    throw new Error("Failed to add user to offboarding review.");
  }
  return { person, alreadyOnDashboard: false };
}

export async function addOffboardingReviewUserByFleetProfileUrl(
  prisma: PrismaClient,
  profileUrl: string,
  input: {
    cookie: string;
    roster?: OffboardingReviewRoster;
  },
): Promise<{ person: OffboardingReviewPerson; alreadyOnDashboard: boolean }> {
  const parsed = parseFleetExpertProfileUrl(profileUrl);
  if (!parsed) {
    throw new Error(
      "Invalid Fleet expert profile URL. Expected …/dashboard/data/experts/<user-id>.",
    );
  }

  const cookie = input.cookie.trim();
  if (!cookie) {
    throw new Error("Fleet session cookie is required when adding by profile URL.");
  }

  const roster = input.roster ?? "task_writers";
  const profiles = loadUserLookupProfiles();
  const localProfile = profiles.find(
    (row) => row.id.toLowerCase() === parsed.userId.toLowerCase(),
  );

  const fleetProfile = await fetchFleetExpertBasicInfo({
    cookie,
    userId: parsed.userId,
  });

  if (fleetProfile.userId !== parsed.userId.toLowerCase()) {
    throw new Error("Fleet profile user id does not match the profile URL.");
  }

  const displayName = localProfile?.fullName ?? fleetProfile.fullName;
  const email = localProfile?.email?.toLowerCase() ?? fleetProfile.email;
  const notes = localProfile
    ? `Fleet profile: ${parsed.normalizedUrl}`
    : `Added from Fleet profile URL (not in users.json): ${parsed.normalizedUrl}`;

  return addOffboardingReviewUser(prisma, {
    userId: parsed.userId,
    roster,
    displayName,
    email,
    notes,
  });
}

export async function addOffboardingReviewUserByQuery(
  prisma: PrismaClient,
  query: string,
  notes?: string | null,
  roster: OffboardingReviewRoster = "task_writers",
  options: { cookie?: string | null } = {},
): Promise<
  | { kind: "added"; person: OffboardingReviewPerson; alreadyOnDashboard: boolean }
  | { kind: "ambiguous"; matches: OffboardingReviewUserLookupMatch[] }
  | { kind: "not_found" }
> {
  const profiles = loadUserLookupProfiles();
  const resolved = resolveOffboardingReviewUserQuery(query, profiles);
  if (!resolved) {
    const localMatches = lookupOffboardingReviewUsers(query, profiles);
    const cookie = options.cookie?.trim();
    const matches =
      cookie && localMatches.length === 0
        ? await searchOffboardingReviewUsersWithFleet(query, cookie)
        : localMatches;
    if (matches.length === 0) return { kind: "not_found" };
    if (matches.length === 1) {
      const match = matches[0]!;
      const result = await addOffboardingReviewUser(prisma, {
        userId: match.userId,
        notes,
        roster,
        displayName: match.displayName,
        email: match.email,
      });
      return {
        kind: "added",
        person: result.person,
        alreadyOnDashboard: result.alreadyOnDashboard,
      };
    }
    return { kind: "ambiguous", matches };
  }
  const result = await addOffboardingReviewUser(prisma, {
    userId: resolved.userId,
    notes,
    roster,
  });
  return {
    kind: "added",
    person: result.person,
    alreadyOnDashboard: result.alreadyOnDashboard,
  };
}

export type OffboardingReviewLoadOptions = {
  roster?: OffboardingReviewRoster;
};

export async function loadOffboardingReviewDashboard(
  prisma: PrismaClient,
  options: OffboardingReviewLoadOptions = {},
): Promise<OffboardingReviewLoadResult> {
  const roster = options.roster ?? "task_writers";
  const csvPath = getOffboardingReviewCsvAbsolutePath(roster);
  const csvExists = existsSync(csvPath);
  const csvContent = csvExists ? readFileSync(csvPath, "utf8") : "";
  const rows = csvExists ? parseCsvToRows(csvContent) : [];
  const nonEmptyRows = rows.filter((row) => row.some((cell) => cell.trim().length > 0));

  const profiles = loadUserLookupProfiles();
  const fleetProfileCache = loadOffboardingFleetProfileCacheMap();
  const profileByEmail = new Map(
    profiles
      .filter((p) => p.email)
      .map((p) => [p.email!.toLowerCase(), p] as const),
  );
  const profileById = new Map(
    profiles.map((p) => [p.id.toLowerCase(), p] as const),
  );
  const snapshotFile = readResultsSnapshotFile();
  const statusByUserKey = loadOffboardingReviewUserStatuses(roster);
  const notesByUserKey = loadOffboardingReviewUserNotes(roster);
  const removedUsers = loadOffboardingReviewRemovedUsers(roster);
  const promptStatsByUserId = await buildPromptStatsByUserId(prisma);
  const expertTaskStatsByUserId = loadOffboardingExpertTaskStatsByUserId();
  const deduped = new Map<string, OffboardingReviewPerson>();

  if (roster !== "task_writers" && nonEmptyRows.length > 0) {
    const normalizedHeader = nonEmptyRows[0]!.map(normalizeKey);
    const nameIndex = normalizedHeader.findIndex((h) => h === "name");
    const emailIndex = normalizedHeader.findIndex((h) => h === "email");
    const conclusionIndex = normalizedHeader.findIndex((h) => h === "conclusion");
    const sourceIndex = normalizedHeader.findIndex((h) => h === "source");
    const notesIndex = normalizedHeader.findIndex((h) => h === "notes");
    const taskIdsIndex = normalizedHeader.findIndex((h) => h === "relevant_task_ids");
    const userIdIndex = normalizedHeader.findIndex(
      (h) => h === "user_id" || h === "fleet_user_id" || h === "profile_id",
    );

    const dataRows = nonEmptyRows.slice(1);
    for (const [idx, row] of dataRows.entries()) {
      const csvName = nameIndex >= 0 ? normalizeCsvValue(row[nameIndex]) : null;
      const csvEmail =
        emailIndex >= 0 ? normalizeCsvValue(row[emailIndex])?.toLowerCase() ?? null : null;
      const explicitUserId =
        userIdIndex >= 0 ? normalizeCsvValue(row[userIdIndex])?.toLowerCase() ?? null : null;
      if (!csvName && !csvEmail && !explicitUserId) continue;
      const profile = csvEmail ? profileByEmail.get(csvEmail) : undefined;
      const userId = explicitUserId ?? profile?.id ?? null;
      const fleetCached = userId ? fleetProfileCache.get(userId.toLowerCase()) : undefined;
      const identity = applyOffboardingFleetProfileIdentity({
        userId,
        csvName,
        matchedDisplayName: profile?.fullName ?? null,
        csvEmail,
        usersJsonFullName: profile?.fullName ?? null,
        usersJsonEmail: profile?.email?.toLowerCase() ?? null,
        fleetProfile: fleetCached
          ? { fullName: fleetCached.fullName, email: fleetCached.email }
          : null,
      });
      const promptStats = userId ? promptStatsByUserId.get(userId.toLowerCase()) : undefined;
      const expertTaskStats = userId
        ? expertTaskStatsSnapshotFromRecord(expertTaskStatsByUserId[userId.toLowerCase()])
        : undefined;
      mergePerson(
        deduped,
        buildOffboardingPerson({
          id: `offboarding-csv-${roster}-${idx + 1}`,
          csvName: identity.csvName,
          csvEmail: identity.csvEmail,
          userId,
          matchedDisplayName: identity.matchedDisplayName,
          conclusion: conclusionIndex >= 0 ? normalizeCsvValue(row[conclusionIndex]) : null,
          source: sourceIndex >= 0 ? normalizeCsvValue(row[sourceIndex]) : null,
          notes: notesIndex >= 0 ? normalizeCsvValue(row[notesIndex]) : null,
          relevantTaskIds:
            taskIdsIndex >= 0 ? splitTaskIds(normalizeCsvValue(row[taskIdsIndex])) : [],
          promptStats,
          expertTaskStats,
          snapshotFile,
          statusByUserKey,
          notesByUserKey,
        }),
      );
    }
  }

  const manualEntries = enrichOffboardingAddedUsersWithFlagTaskIds(
    loadOffboardingReviewAddedUsers(roster),
    roster,
  );
  for (const [idx, entry] of manualEntries.entries()) {
    const profile = profileById.get(entry.userId.toLowerCase());
    const fleetCached = fleetProfileCache.get(entry.userId.toLowerCase());
    const userId = profile?.id ?? entry.userId;
    const identity = applyOffboardingFleetProfileIdentity({
      userId,
      csvName: entry.displayName,
      matchedDisplayName: profile?.fullName ?? entry.displayName,
      csvEmail: entry.email ?? profile?.email?.toLowerCase() ?? null,
      usersJsonFullName: profile?.fullName ?? null,
      usersJsonEmail: profile?.email?.toLowerCase() ?? null,
      fleetProfile: fleetCached
        ? { fullName: fleetCached.fullName, email: fleetCached.email }
        : null,
    });
    const promptStats = promptStatsByUserId.get(userId.toLowerCase());
    const expertTaskStats = expertTaskStatsSnapshotFromRecord(
      expertTaskStatsByUserId[userId.toLowerCase()],
    );
    mergePerson(
      deduped,
      buildOffboardingPerson({
        id: `offboarding-manual-${roster}-${idx + 1}-${userId}`,
        csvName: identity.csvName,
        csvEmail: identity.csvEmail,
        userId,
        matchedDisplayName: identity.matchedDisplayName,
        conclusion: null,
        source: "Manual",
        notes: entry.notes,
        relevantTaskIds: entry.relevantTaskIds ?? [],
        promptStats,
        expertTaskStats,
        snapshotFile,
        addedManually: true,
        statusByUserKey,
        notesByUserKey,
      }),
    );
  }

  return {
    csvPath,
    csvExists,
    roster,
    users: [...deduped.values()].filter(
      (user) =>
        user.addedManually ||
        !isOffboardingReviewUserRemoved(user, removedUsers),
    ),
    manualUserCount: manualEntries.length,
  };
}

export async function runOffboardingChecksForUser(
  prisma: PrismaClient,
  input: {
    userId: string;
    email: string | null;
    mode: "authenticity" | "similarity" | "templating" | "both";
    relevantTaskIds?: string[];
  },
): Promise<OffboardingReviewResultSnapshot> {
  const next = defaultResultSnapshot();
  const nowIso = new Date().toISOString();

  if (input.mode === "authenticity" || input.mode === "both") {
    try {
      const relevantTaskIds = await resolveOffboardingReportRelevantTaskIds(prisma, {
        userId: input.userId,
        email: input.email,
        relevantTaskIds: input.relevantTaskIds,
      });
      const analysis = await analyzeOffboardingAuthenticityWithPangram(prisma, {
        userId: input.userId,
        maxTasks: OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS,
        relevantTaskIds,
      });
      const summary = summarizeOffboardingAuthenticity(
        analysis.tasks,
        OFFBOARDING_AUTHENTICITY_HIGH_PROBABILITY_SCORE,
        analysis.llmSummary,
      );
      next.authenticity = {
        status: "completed",
        checkedAtIso: nowIso,
        taskCount: summary.total,
        highRiskCount: summary.highRiskCount,
        maxAiScore: summary.maxAiScore,
        error: analysis.llmError ?? analysis.loadError,
      };
      if (analysis.llmError || analysis.loadError) {
        next.authenticity.status = "failed";
      }
    } catch (error) {
      next.authenticity = {
        status: "failed",
        checkedAtIso: nowIso,
        taskCount: 0,
        highRiskCount: 0,
        maxAiScore: null,
        error: error instanceof Error ? error.message : "Failed to run authenticity check",
      };
    }
  }

  if (input.mode === "similarity" || input.mode === "both") {
    const { result, snapshot } = await runOffboardingSimilarityAnalysis(prisma, {
      userId: input.userId,
    });
    next.similarity = {
      ...snapshot,
      checkedAtIso: snapshot.checkedAtIso ?? nowIso,
    };
    if (snapshot.status === "completed" && result) {
      await saveOffboardingSimilarityPdfReport(
        { userId: input.userId, email: input.email },
        buildOffboardingSimilarityPdfInput({
          userId: input.userId,
          email: input.email,
          summary: next.similarity,
          result,
        }),
      );
    }
  }

  if (input.mode === "templating") {
    const checkedAtIso = new Date().toISOString();
    try {
      const { tasks, loadError } = await runOffboardingTemplatingAnalysis(prisma, {
        userId: input.userId,
      });
      next.templating = buildOffboardingTemplatingSnapshot(
        tasks,
        checkedAtIso,
        loadError,
      );
      if (next.templating.status === "completed" && tasks.length > 0) {
        await saveOffboardingTemplatingPdfReport(
          { userId: input.userId, email: input.email },
          buildOffboardingTemplatingPdfInput({
            tasks,
            summary: next.templating,
          }),
        );
      }
    } catch (error) {
      next.templating = {
        status: "failed",
        checkedAtIso,
        taskCount: 0,
        suspectedTaskCount: 0,
        templateGroupCount: 0,
        maxTemplateGroupSize: null,
        maxPairwiseOverlapPercent: null,
        error:
          error instanceof Error ? error.message : "Failed to run templating check",
      };
    }
  }

  const key = resultSnapshotKey(input.userId, input.email);
  if (key) {
    const file = readResultsSnapshotFile();
    const previous = normalizeResultSnapshot(file.byUserKey[key]);
    const merged: OffboardingReviewResultSnapshot = {
      ...previous,
      authenticity:
        input.mode === "similarity" || input.mode === "templating"
          ? previous.authenticity
          : next.authenticity,
      similarity:
        input.mode === "authenticity" || input.mode === "templating"
          ? previous.similarity
          : next.similarity,
      templating: input.mode === "templating" ? next.templating : previous.templating,
    };
    file.byUserKey[key] = merged;
    file.updatedAtIso = nowIso;
    await writeResultsSnapshotFile(file);
    return merged;
  }

  return next;
}
