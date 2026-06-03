import type { PromptScore } from "@/generated/prisma/enums";
import type {
  RecentOnboardScoreBreakdown,
  RecentOnboardsProjectOption,
} from "@/lib/recent-onboards-analysis";
import {
  getProjectFilterShortLabel,
  parseProjectFilter,
  UNASSIGNED_PROJECT_QUERY,
  type ProjectFilter,
} from "@/lib/task-project";

export const NEW_USERS_MAX_JOIN_DAYS = 14;

/** Internal Fleet accounts excluded from the new-users cohort. */
export const NEW_USERS_EXCLUDED_EMAIL_SUFFIX = "@fleet.so";

const DAY_MS = 24 * 60 * 60 * 1000;

export function isExcludedNewUsersEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(NEW_USERS_EXCLUDED_EMAIL_SUFFIX);
}

export type NewUsersCohortSource = "fleet-export" | "onboard-csv";

export type NewUsersScoreBreakdown = RecentOnboardScoreBreakdown;

export type NewUsersReportUserRow = {
  userId: string | null;
  email: string;
  displayName: string;
  dateJoinedLabel: string | null;
  dateJoinedIso: string | null;
  daysSinceJoin: number | null;
  userKey: string | null;
  encodedUserKey: string | null;
  tasksAllStatuses: number;
  tasksProduction: number;
  /** Production lifecycle tasks with no rubric score yet. */
  tasksProductionUnscored: number;
  tasksNonProduction: number;
  lifecycleCounts: Array<{ key: string; count: number }>;
  /** Rubric tiers across every lifecycle (staging, production, etc.). */
  scores: NewUsersScoreBreakdown;
  /** Rubric tiers for production lifecycle only — matches home `/` with Task status = production. */
  scoresProduction: NewUsersScoreBreakdown;
};

export type NewUsersTaskSample = {
  id: string;
  score: PromptScore;
  sourceKey: string | null;
  projectKey: string;
  envKey: string | null;
  writerEmail: string;
  writerName: string;
  rationale: string | null;
  bodyPreview: string;
  lifecycleStatus: string | null;
};

/** @deprecated Use {@link NewUsersTaskSample}. */
export type NewUsersPoorTaskSample = NewUsersTaskSample;

export type NewUsersReportBuildOptions = {
  maxJoinDays?: number;
  now?: Date;
  /** When not `all`, task counts and coaching samples are limited to this project. */
  project?: ProjectFilter;
};

export type NewUsersReport = {
  maxJoinDays: number;
  /** Active project scope (`all` = every imported project). */
  projectFilter: ProjectFilter;
  projectOptions: RecentOnboardsProjectOption[];
  cohortSource: NewUsersCohortSource;
  fleetExportRelativePath: string;
  fleetExportExists: boolean;
  fleetExportMemberCount: number;
  onboardCsvRelativePath: string;
  onboardCsvExists: boolean;
  onboardEmailCount: number;
  cohortUserCount: number;
  cohortWithoutJoinDate: number;
  users: NewUsersReportUserRow[];
  aggregate: NewUsersScoreBreakdown;
  /** EXCELLENT-scored tasks in cohort. */
  strongTaskSamples: NewUsersTaskSample[];
  /** POOR- and AVERAGE-scored tasks in cohort. */
  weakTaskSamples: NewUsersTaskSample[];
  /** @deprecated Use {@link weakTaskSamples}. */
  poorTaskSamples: NewUsersTaskSample[];
};

function dateMillis(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isJoinedWithinDays(
  dateJoinedIso: string | null,
  now: Date,
  maxDays: number,
): boolean {
  const joined = dateMillis(dateJoinedIso);
  if (joined == null) return false;
  const ageMs = now.getTime() - joined;
  if (ageMs < 0) return false;
  return ageMs < maxDays * DAY_MS;
}

export function daysSinceJoin(
  dateJoinedIso: string | null,
  now: Date,
): number | null {
  const joined = dateMillis(dateJoinedIso);
  if (joined == null) return null;
  const days = Math.floor((now.getTime() - joined) / DAY_MS);
  return days < 0 ? 0 : days;
}

/** Map URL/project filter values to recent-onboards project filter keys. */
export function newUsersProjectFilterToTaskKey(
  filter: ProjectFilter,
): string | null {
  if (filter === "all") return null;
  if (filter === UNASSIGNED_PROJECT_QUERY) return "unassigned";
  return filter;
}

export function resolveNewUsersProjectFilter(
  requested: ProjectFilter,
  options: RecentOnboardsProjectOption[],
): ProjectFilter {
  if (requested === "all") return "all";
  const taskKey = newUsersProjectFilterToTaskKey(requested);
  if (taskKey == null) return "all";
  return options.some((opt) => opt.value === taskKey) ? requested : "all";
}

/** Parse `?project=` from report page search params. */
export function parseNewUsersReportSearchParams(
  raw: Record<string, string | string[] | undefined>,
): ProjectFilter {
  return parseProjectFilter(raw);
}

export function newUsersReportProjectLabel(project: ProjectFilter): string {
  return getProjectFilterShortLabel(project);
}
