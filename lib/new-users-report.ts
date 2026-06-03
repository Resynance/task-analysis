import { existsSync } from "node:fs";
import type { PrismaClient } from "@/generated/prisma/client";
import type { PromptScore } from "@/generated/prisma/enums";
import {
  aggregateRecentOnboardSummaries,
  analyzeRecentOnboards,
  buildRecentOnboardSummariesForCohort,
  collectRecentOnboardProjectOptions,
  filterRecentOnboardSummariesByProject,
  scoreCounts,
  type RecentOnboardPromptSummary,
  type RecentOnboardSummary,
} from "@/lib/recent-onboards-analysis";
import type { ProjectFilter } from "@/lib/task-project";
import {
  getRecentOnboardsCsvAbsolute,
  getRecentOnboardsCsvRelative,
} from "@/lib/repo-paths";
import { compareByLastName } from "@/lib/person-name-sort";
import { loadUsersWithJoinDatesExport } from "@/lib/users-with-join-dates-export";
import {
  daysSinceJoin,
  isExcludedNewUsersEmail,
  isJoinedWithinDays,
  NEW_USERS_MAX_JOIN_DAYS,
  newUsersProjectFilterToTaskKey,
  resolveNewUsersProjectFilter,
  type NewUsersCohortSource,
  type NewUsersReport,
  type NewUsersReportBuildOptions,
  type NewUsersReportUserRow,
  type NewUsersTaskSample,
} from "@/lib/new-users-report-types";
import type { RecentOnboardsProjectOption } from "@/lib/recent-onboards-analysis";

export {
  daysSinceJoin,
  isExcludedNewUsersEmail,
  isJoinedWithinDays,
  NEW_USERS_EXCLUDED_EMAIL_SUFFIX,
  NEW_USERS_MAX_JOIN_DAYS,
  newUsersProjectFilterToTaskKey,
  newUsersReportProjectLabel,
  parseNewUsersReportSearchParams,
  resolveNewUsersProjectFilter,
  type NewUsersCohortSource,
  type NewUsersPoorTaskSample,
  type NewUsersReport,
  type NewUsersReportBuildOptions,
  type NewUsersReportUserRow,
  type NewUsersScoreBreakdown,
  type NewUsersTaskSample,
} from "@/lib/new-users-report-types";

const STRONG_TASK_SCORES = new Set<PromptScore>(["EXCELLENT"]);
const WEAK_TASK_SCORES = new Set<PromptScore>(["POOR", "AVERAGE"]);

function dateMillis(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isProductionPrompt(prompt: RecentOnboardPromptSummary): boolean {
  const status = prompt.lifecycleStatus?.trim().toLowerCase();
  return status === "production";
}

function countProductionTasks(prompts: RecentOnboardPromptSummary[]): number {
  return prompts.filter(isProductionPrompt).length;
}

function countProductionUnscoredTasks(
  prompts: RecentOnboardPromptSummary[],
): number {
  return prompts.filter((p) => isProductionPrompt(p) && p.score == null).length;
}

function summaryToUserRow(
  summary: RecentOnboardSummary,
  now: Date,
): NewUsersReportUserRow {
  const productionPrompts = summary.prompts.filter(isProductionPrompt);
  return {
    userId: summary.userId,
    email: summary.email,
    displayName: summary.displayName ?? summary.email,
    dateJoinedLabel: summary.dateJoinedLabel,
    dateJoinedIso: summary.dateJoinedIso,
    daysSinceJoin: daysSinceJoin(summary.dateJoinedIso, now),
    userKey: summary.userKey,
    encodedUserKey: summary.encodedUserKey,
    tasksAllStatuses: summary.prompts.length,
    tasksProduction: productionPrompts.length,
    tasksProductionUnscored: countProductionUnscoredTasks(summary.prompts),
    tasksNonProduction: summary.prompts.length - productionPrompts.length,
    lifecycleCounts: summary.lifecycleCounts,
    scores: summary.scores,
    scoresProduction: scoreCounts(productionPrompts),
  };
}

function sortUsersByLastName(users: NewUsersReportUserRow[]): NewUsersReportUserRow[] {
  return [...users].sort(compareByLastName);
}

function truncateBody(body: string, max = 400): string {
  const t = body.trim().replace(/\s+/g, " ");
  return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}

function taskSamplesFromSummaries(
  users: NewUsersReportUserRow[],
  summariesByEmail: Map<string, RecentOnboardSummary>,
  rationalesByPromptId: Map<string, string | null>,
  scores: Set<PromptScore>,
): NewUsersTaskSample[] {
  const out: NewUsersTaskSample[] = [];
  for (const user of users) {
    const summary = summariesByEmail.get(user.email.toLowerCase());
    if (!summary) continue;
    for (const prompt of summary.prompts) {
      if (!prompt.score || !scores.has(prompt.score)) continue;
      const rationale = rationalesByPromptId.get(prompt.id) ?? null;
      const previewSource =
        rationale?.trim() ||
        (prompt.sourceKey ? `Task ${prompt.sourceKey}` : prompt.id);
      out.push({
        id: prompt.id,
        score: prompt.score,
        sourceKey: prompt.sourceKey,
        projectKey: prompt.projectKey,
        envKey: prompt.envKey,
        writerEmail: user.email,
        writerName: user.displayName,
        rationale,
        bodyPreview: truncateBody(previewSource),
        lifecycleStatus: prompt.lifecycleStatus,
      });
    }
  }
  return out.sort(
    (a, b) => a.writerEmail.localeCompare(b.writerEmail) || a.id.localeCompare(b.id),
  );
}

async function loadRationalesForSummaries(
  prisma: PrismaClient,
  cohortSummaries: RecentOnboardSummary[],
): Promise<Map<string, string | null>> {
  const scoredIds = cohortSummaries.flatMap((s) =>
    s.prompts
      .filter(
        (p) =>
          p.score &&
          (STRONG_TASK_SCORES.has(p.score) || WEAK_TASK_SCORES.has(p.score)),
      )
      .map((p) => p.id),
  );
  if (scoredIds.length === 0) return new Map();
  const rationaleRows = await prisma.prompt.findMany({
    where: { id: { in: scoredIds } },
    select: { id: true, rationale: true },
  });
  return new Map(rationaleRows.map((r) => [r.id, r.rationale] as const));
}

function filterSummariesByProject(
  summaries: RecentOnboardSummary[],
  project: ProjectFilter,
): RecentOnboardSummary[] {
  const taskKey = newUsersProjectFilterToTaskKey(project);
  if (taskKey == null) return summaries;
  return filterRecentOnboardSummariesByProject(summaries, {
    mode: "include",
    values: new Set([taskKey]),
  });
}

async function assembleNewUsersReport(
  prisma: PrismaClient,
  cohortSummaries: RecentOnboardSummary[],
  meta: Omit<
    NewUsersReport,
    | "users"
    | "aggregate"
    | "strongTaskSamples"
    | "weakTaskSamples"
    | "poorTaskSamples"
    | "projectFilter"
    | "projectOptions"
  >,
  projectFilter: ProjectFilter,
  now: Date,
): Promise<NewUsersReport> {
  const projectOptions = collectRecentOnboardProjectOptions(cohortSummaries);
  const effectiveProject = resolveNewUsersProjectFilter(projectFilter, projectOptions);
  const filteredSummaries = filterSummariesByProject(cohortSummaries, effectiveProject);

  const users = sortUsersByLastName(
    filteredSummaries.map((summary) => summaryToUserRow(summary, now)),
  );

  const summariesByEmail = new Map(
    filteredSummaries.map((s) => [s.email.toLowerCase(), s] as const),
  );
  const rationalesByPromptId = await loadRationalesForSummaries(
    prisma,
    filteredSummaries,
  );
  const taskSamples = buildTaskSampleFields(
    users,
    summariesByEmail,
    rationalesByPromptId,
  );

  return {
    ...meta,
    projectFilter: effectiveProject,
    projectOptions,
    users,
    aggregate: aggregateRecentOnboardSummaries(filteredSummaries),
    ...taskSamples,
  };
}

function buildTaskSampleFields(
  users: NewUsersReportUserRow[],
  summariesByEmail: Map<string, RecentOnboardSummary>,
  rationalesByPromptId: Map<string, string | null>,
) {
  const strongTaskSamples = taskSamplesFromSummaries(
    users,
    summariesByEmail,
    rationalesByPromptId,
    STRONG_TASK_SCORES,
  );
  const weakTaskSamples = taskSamplesFromSummaries(
    users,
    summariesByEmail,
    rationalesByPromptId,
    WEAK_TASK_SCORES,
  );
  return { strongTaskSamples, weakTaskSamples, poorTaskSamples: weakTaskSamples };
}

function sortCohortSummaries(
  summaries: RecentOnboardSummary[],
): RecentOnboardSummary[] {
  return [...summaries].sort((a, b) => {
    const aj = dateMillis(a.dateJoinedIso) ?? 0;
    const bj = dateMillis(b.dateJoinedIso) ?? 0;
    return (
      bj - aj ||
      b.prompts.length - a.prompts.length ||
      a.email.localeCompare(b.email)
    );
  });
}

export type NewUsersCohortSliceMeta = {
  maxJoinDays: number;
  cohortSource: NewUsersCohortSource;
  fleetExportRelativePath: string;
  fleetExportExists: boolean;
  fleetExportMemberCount: number;
  onboardCsvRelativePath: string;
  onboardCsvExists: boolean;
  onboardEmailCount: number;
  cohortUserCount: number;
  cohortWithoutJoinDate: number;
};

export type NewUsersCohortSlice = NewUsersCohortSliceMeta & {
  now: Date;
  projectFilter: ProjectFilter;
  projectOptions: RecentOnboardsProjectOption[];
  filteredSummaries: RecentOnboardSummary[];
};

async function loadNewUsersCohortSliceFromFleetExport(
  prisma: PrismaClient,
  maxJoinDays: number,
  now: Date,
  projectFilter: ProjectFilter,
  fleetExport = loadUsersWithJoinDatesExport(),
): Promise<NewUsersCohortSlice> {
  const cohortInputs = fleetExport.members
    .filter((member) => !isExcludedNewUsersEmail(member.email))
    .filter((member) => isJoinedWithinDays(member.dateJoinedIso, now, maxJoinDays))
    .map((member, index) => ({
      email: member.email,
      rowNumber: index + 1,
      dateJoinedLabel: member.dateJoinedLabel,
      dateJoinedIso: member.dateJoinedIso,
      userId: member.id,
      displayName: member.displayName,
    }));

  const allSummaries = await buildRecentOnboardSummariesForCohort(
    prisma,
    cohortInputs,
  );
  const cohortSummaries = sortCohortSummaries(allSummaries);
  const withJoinInExport = fleetExport.members.filter((m) => m.dateJoinedIso).length;
  const projectOptions = collectRecentOnboardProjectOptions(cohortSummaries);
  const effectiveProject = resolveNewUsersProjectFilter(projectFilter, projectOptions);
  const filteredSummaries = filterSummariesByProject(
    cohortSummaries,
    effectiveProject,
  );

  return {
    maxJoinDays,
    now,
    projectFilter: effectiveProject,
    projectOptions,
    filteredSummaries,
    cohortSource: "fleet-export",
    fleetExportRelativePath: fleetExport.fileRelativePath,
    fleetExportExists: fleetExport.fileExists,
    fleetExportMemberCount: fleetExport.sourceTotal ?? fleetExport.members.length,
    onboardCsvRelativePath: getRecentOnboardsCsvRelative(),
    onboardCsvExists: existsSync(getRecentOnboardsCsvAbsolute()),
    onboardEmailCount: withJoinInExport,
    cohortUserCount: cohortSummaries.length,
    cohortWithoutJoinDate: 0,
  };
}

async function loadNewUsersCohortSliceFromOnboardCsv(
  prisma: PrismaClient,
  maxJoinDays: number,
  now: Date,
  projectFilter: ProjectFilter,
): Promise<NewUsersCohortSlice> {
  const fleetExport = loadUsersWithJoinDatesExport();
  const analysis = await analyzeRecentOnboards(prisma);

  const cohortSummaries = sortCohortSummaries(
    analysis.summaries.filter(
      (summary) =>
        !isExcludedNewUsersEmail(summary.email) &&
        isJoinedWithinDays(summary.dateJoinedIso, now, maxJoinDays),
    ),
  );
  const cohortWithoutJoinDate = analysis.summaries.filter(
    (summary) => !summary.dateJoinedIso,
  ).length;
  const projectOptions = collectRecentOnboardProjectOptions(cohortSummaries);
  const effectiveProject = resolveNewUsersProjectFilter(projectFilter, projectOptions);
  const filteredSummaries = filterSummariesByProject(
    cohortSummaries,
    effectiveProject,
  );

  return {
    maxJoinDays,
    now,
    projectFilter: effectiveProject,
    projectOptions,
    filteredSummaries,
    cohortSource: "onboard-csv",
    fleetExportRelativePath: fleetExport.fileRelativePath,
    fleetExportExists: fleetExport.fileExists,
    fleetExportMemberCount: fleetExport.sourceTotal ?? fleetExport.members.length,
    onboardCsvRelativePath: analysis.csvRelativePath,
    onboardCsvExists: analysis.csvExists,
    onboardEmailCount: analysis.inputEmails.length,
    cohortUserCount: cohortSummaries.length,
    cohortWithoutJoinDate,
  };
}

/** Shared cohort + project scope for new-users reports. */
export async function loadNewUsersCohortSlice(
  prisma: PrismaClient,
  options: NewUsersReportBuildOptions = {},
): Promise<NewUsersCohortSlice> {
  const maxJoinDays = options.maxJoinDays ?? NEW_USERS_MAX_JOIN_DAYS;
  const now = options.now ?? new Date();
  const projectFilter = options.project ?? "all";
  const fleetExport = loadUsersWithJoinDatesExport();

  if (fleetExport.fileExists && fleetExport.members.length > 0) {
    return loadNewUsersCohortSliceFromFleetExport(
      prisma,
      maxJoinDays,
      now,
      projectFilter,
      fleetExport,
    );
  }

  return loadNewUsersCohortSliceFromOnboardCsv(
    prisma,
    maxJoinDays,
    now,
    projectFilter,
  );
}

async function buildNewUsersReportFromFleetExport(
  prisma: PrismaClient,
  maxJoinDays: number,
  now: Date,
  projectFilter: ProjectFilter,
  fleetExport = loadUsersWithJoinDatesExport(),
): Promise<NewUsersReport> {
  const slice = await loadNewUsersCohortSliceFromFleetExport(
    prisma,
    maxJoinDays,
    now,
    projectFilter,
    fleetExport,
  );
  const {
    filteredSummaries,
    projectFilter: effectiveProject,
    projectOptions: _projectOptions,
    now: sliceNow,
    ...meta
  } = slice;
  return assembleNewUsersReport(
    prisma,
    filteredSummaries,
    meta,
    effectiveProject,
    sliceNow,
  );
}

async function buildNewUsersReportFromOnboardCsv(
  prisma: PrismaClient,
  maxJoinDays: number,
  now: Date,
  projectFilter: ProjectFilter,
): Promise<NewUsersReport> {
  const slice = await loadNewUsersCohortSliceFromOnboardCsv(
    prisma,
    maxJoinDays,
    now,
    projectFilter,
  );
  const {
    filteredSummaries,
    projectFilter: effectiveProject,
    projectOptions: _projectOptions,
    now: sliceNow,
    ...meta
  } = slice;
  return assembleNewUsersReport(
    prisma,
    filteredSummaries,
    meta,
    effectiveProject,
    sliceNow,
  );
}

/**
 * Writers who joined within `maxJoinDays`. Prefers `users/users_with_join_dates.json`
 * (Fleet team export); falls back to onboard CSV + optional join-date enrichment.
 */
export async function buildNewUsersReport(
  prisma: PrismaClient,
  options: NewUsersReportBuildOptions = {},
): Promise<NewUsersReport> {
  const maxJoinDays = options.maxJoinDays ?? NEW_USERS_MAX_JOIN_DAYS;
  const now = options.now ?? new Date();
  const projectFilter = options.project ?? "all";
  const fleetExport = loadUsersWithJoinDatesExport();

  if (fleetExport.fileExists && fleetExport.members.length > 0) {
    return buildNewUsersReportFromFleetExport(
      prisma,
      maxJoinDays,
      now,
      projectFilter,
      fleetExport,
    );
  }

  return buildNewUsersReportFromOnboardCsv(
    prisma,
    maxJoinDays,
    now,
    projectFilter,
  );
}

/** @deprecated Use {@link buildNewUsersReport} onboard CSV fields. */
export function getNewUsersOnboardCsvRelative(): string {
  return getRecentOnboardsCsvRelative();
}
