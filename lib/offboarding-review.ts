import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PrismaClient } from "@/generated/prisma/client";
import { parseCsvToRows, normalizeCsvHeader } from "@/lib/dataset/csv-rfc4180";
import { fetchPromptLibraryMeta } from "@/lib/prompt-library-page";
import { analyzeOffboardingAuthenticityWithPangram } from "@/lib/offboarding-review-pangram-authenticity";
import { summarizeOffboardingPangramAuthenticity } from "@/lib/offboarding-review-authenticity-summary";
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
import { loadUserLookupProfiles } from "@/lib/users-lookup";
import {
  appendOffboardingReviewAddedUser,
  loadOffboardingReviewAddedUsers,
} from "@/lib/offboarding-review-added-users";
import {
  loadOffboardingReviewUserStatuses,
  offboardingUserStatusStorageKey,
  upsertOffboardingReviewUserStatus,
} from "@/lib/offboarding-review-user-statuses";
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
  OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS,
  offboardingPersonDedupeKey,
  type OffboardingReviewExpertTaskStatsSnapshot,
  type OffboardingReviewPerson,
  type OffboardingReviewResultSnapshot,
  type OffboardingReviewUserLookupMatch,
} from "@/lib/offboarding-review-shared";

export {
  OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS,
  filterOffboardingReviewUsers,
  offboardingPersonDedupeKey,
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

const OFFBOARDING_REVIEW_RESULTS_RELATIVE_DEFAULT =
  "projects/offboarding-review/results.json";
const OFFBOARDING_REVIEW_CSV_ABSOLUTE_DEFAULT =
  "/Users/max/Downloads/Flagged Workers_tasks - Flagged workers_tasks.csv";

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
  return {
    authenticity: {
      status: "not_run",
      checkedAtIso: null,
      taskCount: 0,
      highRiskCount: 0,
      maxAiScore: null,
      error: null,
    },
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
      previewText: null,
      matchCount: 0,
      error: null,
    },
  };
}

function normalizeResultSnapshot(
  snapshot: Partial<OffboardingReviewResultSnapshot> | undefined,
): OffboardingReviewResultSnapshot {
  const defaults = defaultResultSnapshot();
  if (!snapshot) return defaults;
  return {
    authenticity: { ...defaults.authenticity, ...snapshot.authenticity },
    similarity: { ...defaults.similarity, ...snapshot.similarity },
    templating: { ...defaults.templating, ...snapshot.templating },
    slackThread: { ...defaults.slackThread, ...snapshot.slackThread },
  };
}

export function getOffboardingReviewCsvAbsolutePath(): string {
  const configured = (process.env.TASK_ANALYSIS_OFFBOARDING_REVIEW_CSV ?? "").trim();
  return configured || OFFBOARDING_REVIEW_CSV_ABSOLUTE_DEFAULT;
}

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
}): OffboardingReviewPerson {
  const resultKey = resultSnapshotKey(input.userId, input.csvEmail);
  const statusKey = offboardingUserStatusStorageKey({
    userId: input.userId,
    csvEmail: input.csvEmail,
    rowId: input.id,
  });
  const savedRecord = input.statusByUserKey[statusKey] ?? null;
  const workflowStatus = resolveOffboardingReviewWorkflowStatus({
    savedStatus: savedRecord?.status ?? null,
    conclusion: input.conclusion,
    source: input.source,
    notes: input.notes,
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
    notes: input.notes,
    relevantTaskIds: input.relevantTaskIds,
    userId: input.userId,
    matchedDisplayName: input.matchedDisplayName,
    promptCount: input.promptStats?.count ?? 0,
    latestPromptCreatedAtIso: input.promptStats?.latestIso ?? null,
    expertTaskStats: input.expertTaskStats ?? emptyExpertTaskStatsSnapshot(),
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
  };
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
  };
}

export async function refreshOffboardingExpertTaskStatsForUser(input: {
  cookie: string;
  userId: string;
}): Promise<OffboardingReviewExpertTaskStatsSnapshot> {
  const stats = await fetchFleetExpertTaskStats(input);
  const saved = await saveOffboardingExpertTaskStatsForUser(input.userId, stats);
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

export async function addOffboardingReviewUser(
  prisma: PrismaClient,
  input: { userId: string; notes?: string | null },
): Promise<{ person: OffboardingReviewPerson; alreadyOnDashboard: boolean }> {
  const profiles = loadUserLookupProfiles();
  const profile = profiles.find(
    (row) => row.id.toLowerCase() === input.userId.trim().toLowerCase(),
  );
  if (!profile) {
    throw new Error("User not found in users.json — cannot add to offboarding review.");
  }

  const dashboard = await loadOffboardingReviewDashboard(prisma);
  const dedupeKey = offboardingPersonDedupeKey({
    id: "probe",
    csvName: null,
    csvEmail: profile.email?.toLowerCase() ?? null,
    userId: profile.id,
    matchedDisplayName: profile.fullName,
    conclusion: null,
    source: null,
    notes: null,
    relevantTaskIds: [],
    promptCount: 0,
    latestPromptCreatedAtIso: null,
    expertTaskStats: emptyExpertTaskStatsSnapshot(),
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

  await appendOffboardingReviewAddedUser({
    userId: profile.id,
    email: profile.email?.toLowerCase() ?? null,
    displayName: profile.fullName,
    notes: input.notes ?? null,
  });

  const refreshed = await loadOffboardingReviewDashboard(prisma);
  const person = refreshed.users.find(
    (user) => offboardingPersonDedupeKey(user) === dedupeKey,
  );
  if (!person) {
    throw new Error("Failed to add user to offboarding review.");
  }
  return { person, alreadyOnDashboard: false };
}

export async function addOffboardingReviewUserByQuery(
  prisma: PrismaClient,
  query: string,
  notes?: string | null,
): Promise<
  | { kind: "added"; person: OffboardingReviewPerson; alreadyOnDashboard: boolean }
  | { kind: "ambiguous"; matches: OffboardingReviewUserLookupMatch[] }
  | { kind: "not_found" }
> {
  const profiles = loadUserLookupProfiles();
  const resolved = resolveOffboardingReviewUserQuery(query, profiles);
  if (!resolved) {
    const matches = lookupOffboardingReviewUsers(query, profiles);
    if (matches.length === 0) return { kind: "not_found" };
    return { kind: "ambiguous", matches };
  }
  const result = await addOffboardingReviewUser(prisma, {
    userId: resolved.userId,
    notes,
  });
  return {
    kind: "added",
    person: result.person,
    alreadyOnDashboard: result.alreadyOnDashboard,
  };
}

export async function loadOffboardingReviewDashboard(
  prisma: PrismaClient,
): Promise<OffboardingReviewLoadResult> {
  const csvPath = getOffboardingReviewCsvAbsolutePath();
  const csvExists = existsSync(csvPath);
  const csvContent = csvExists ? readFileSync(csvPath, "utf8") : "";
  const rows = csvExists ? parseCsvToRows(csvContent) : [];
  const nonEmptyRows = rows.filter((row) => row.some((cell) => cell.trim().length > 0));

  const profiles = loadUserLookupProfiles();
  const profileByEmail = new Map(
    profiles
      .filter((p) => p.email)
      .map((p) => [p.email!.toLowerCase(), p] as const),
  );
  const profileById = new Map(
    profiles.map((p) => [p.id.toLowerCase(), p] as const),
  );
  const snapshotFile = readResultsSnapshotFile();
  const statusByUserKey = loadOffboardingReviewUserStatuses();
  const promptStatsByUserId = await buildPromptStatsByUserId(prisma);
  const expertTaskStatsByUserId = loadOffboardingExpertTaskStatsByUserId();
  const deduped = new Map<string, OffboardingReviewPerson>();

  if (nonEmptyRows.length > 0) {
    const normalizedHeader = nonEmptyRows[0]!.map(normalizeKey);
    const nameIndex = normalizedHeader.findIndex((h) => h === "name");
    const emailIndex = normalizedHeader.findIndex((h) => h === "email");
    const conclusionIndex = normalizedHeader.findIndex((h) => h === "conclusion");
    const sourceIndex = normalizedHeader.findIndex((h) => h === "source");
    const notesIndex = normalizedHeader.findIndex((h) => h === "notes");
    const taskIdsIndex = normalizedHeader.findIndex((h) => h === "relevant_task_ids");

    const dataRows = nonEmptyRows.slice(1);
    for (const [idx, row] of dataRows.entries()) {
      const csvName = nameIndex >= 0 ? normalizeCsvValue(row[nameIndex]) : null;
      const csvEmail =
        emailIndex >= 0 ? normalizeCsvValue(row[emailIndex])?.toLowerCase() ?? null : null;
      if (!csvName && !csvEmail) continue;
      const profile = csvEmail ? profileByEmail.get(csvEmail) : undefined;
      const userId = profile?.id ?? null;
      const promptStats = userId ? promptStatsByUserId.get(userId.toLowerCase()) : undefined;
      const expertTaskStats = userId
        ? expertTaskStatsSnapshotFromRecord(expertTaskStatsByUserId[userId.toLowerCase()])
        : undefined;
      mergePerson(
        deduped,
        buildOffboardingPerson({
          id: `offboarding-csv-${idx + 1}`,
          csvName,
          csvEmail,
          userId,
          matchedDisplayName: profile?.fullName ?? null,
          conclusion: conclusionIndex >= 0 ? normalizeCsvValue(row[conclusionIndex]) : null,
          source: sourceIndex >= 0 ? normalizeCsvValue(row[sourceIndex]) : null,
          notes: notesIndex >= 0 ? normalizeCsvValue(row[notesIndex]) : null,
          relevantTaskIds:
            taskIdsIndex >= 0 ? splitTaskIds(normalizeCsvValue(row[taskIdsIndex])) : [],
          promptStats,
          expertTaskStats,
          snapshotFile,
          statusByUserKey,
        }),
      );
    }
  }

  const manualEntries = loadOffboardingReviewAddedUsers();
  for (const [idx, entry] of manualEntries.entries()) {
    const profile = profileById.get(entry.userId.toLowerCase());
    const email = entry.email ?? profile?.email?.toLowerCase() ?? null;
    const userId = profile?.id ?? entry.userId;
    const promptStats = promptStatsByUserId.get(userId.toLowerCase());
    const expertTaskStats = expertTaskStatsSnapshotFromRecord(
      expertTaskStatsByUserId[userId.toLowerCase()],
    );
    mergePerson(
      deduped,
      buildOffboardingPerson({
        id: `offboarding-manual-${idx + 1}-${userId}`,
        csvName: entry.displayName,
        csvEmail: email,
        userId,
        matchedDisplayName: profile?.fullName ?? entry.displayName,
        conclusion: null,
        source: "Manual",
        notes: entry.notes,
        relevantTaskIds: [],
        promptStats,
        expertTaskStats,
        snapshotFile,
        addedManually: true,
        statusByUserKey,
      }),
    );
  }

  return {
    csvPath,
    csvExists,
    users: [...deduped.values()],
    manualUserCount: manualEntries.length,
  };
}

export async function runOffboardingChecksForUser(
  prisma: PrismaClient,
  input: {
    userId: string;
    email: string | null;
    mode: "authenticity" | "similarity" | "templating" | "both";
  },
): Promise<OffboardingReviewResultSnapshot> {
  const next = defaultResultSnapshot();
  const nowIso = new Date().toISOString();

  if (input.mode === "authenticity" || input.mode === "both") {
    try {
      const analysis = await analyzeOffboardingAuthenticityWithPangram(prisma, {
        userId: input.userId,
        maxTasks: OFFBOARDING_AUTHENTICITY_MAX_RECENT_TASKS,
      });
      const summary = summarizeOffboardingPangramAuthenticity(
        analysis.tasks,
        OFFBOARDING_AUTHENTICITY_HIGH_PROBABILITY_SCORE,
      );
      next.authenticity = {
        status: "completed",
        checkedAtIso: nowIso,
        taskCount: summary.total,
        highRiskCount: summary.highRiskCount,
        maxAiScore: summary.maxAiScore,
        error: analysis.pangramError ?? analysis.loadError,
      };
      if (analysis.pangramError || analysis.loadError) {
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
