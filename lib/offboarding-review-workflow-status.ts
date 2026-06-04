/** Client-safe workflow status for offboarding review dashboard rows. */

export const OFFBOARDING_REVIEW_WORKFLOW_STATUSES = [
  "pending",
  "thread_created",
  "monitoring",
  "boot",
  "cleared",
] as const;

export type OffboardingReviewWorkflowStatus =
  (typeof OFFBOARDING_REVIEW_WORKFLOW_STATUSES)[number];

export const OFFBOARDING_REVIEW_WORKFLOW_STATUS_LABELS: Record<
  OffboardingReviewWorkflowStatus,
  string
> = {
  pending: "Pending",
  thread_created: "Thread created",
  monitoring: "Monitoring",
  boot: "Boot",
  cleared: "Cleared",
};

export function isOffboardingReviewWorkflowStatus(
  value: string,
): value is OffboardingReviewWorkflowStatus {
  return (OFFBOARDING_REVIEW_WORKFLOW_STATUSES as readonly string[]).includes(value);
}

export function offboardingReviewWorkflowStatusLabel(
  status: OffboardingReviewWorkflowStatus,
): string {
  return OFFBOARDING_REVIEW_WORKFLOW_STATUS_LABELS[status];
}

/** True when source-notes fields indicate the user is already in boot. */
export function sourceNotesIndicateBoot(input: {
  conclusion: string | null;
  source: string | null;
  notes: string | null;
}): boolean {
  const parts = [input.conclusion, input.source, input.notes]
    .filter((value): value is string => Boolean(value?.trim()))
    .join(" ")
    .toLowerCase();
  if (!parts) return false;
  return /\bboot\b/.test(parts);
}

export function resolveOffboardingReviewWorkflowStatus(input: {
  savedStatus: OffboardingReviewWorkflowStatus | null;
  conclusion: string | null;
  source: string | null;
  notes: string | null;
}): OffboardingReviewWorkflowStatus {
  if (input.savedStatus) return input.savedStatus;
  if (sourceNotesIndicateBoot(input)) return "boot";
  return "pending";
}

export const OFFBOARDING_MONITORING_RECHECK_DAYS = 14;

export function recheckAtFromMonitoringStart(monitoringStartedAtIso: string): string {
  const startMs = Date.parse(monitoringStartedAtIso);
  if (Number.isNaN(startMs)) {
    return new Date().toISOString();
  }
  const recheck = new Date(startMs);
  recheck.setUTCDate(recheck.getUTCDate() + OFFBOARDING_MONITORING_RECHECK_DAYS);
  return recheck.toISOString();
}

export type OffboardingReviewUserStatusRecord = {
  status: OffboardingReviewWorkflowStatus;
  monitoringStartedAtIso: string | null;
  recheckAtIso: string | null;
};

export function nextOffboardingUserStatusRecord(
  previous: OffboardingReviewUserStatusRecord | null,
  nextStatus: OffboardingReviewWorkflowStatus,
  nowIso = new Date().toISOString(),
): OffboardingReviewUserStatusRecord {
  if (nextStatus !== "monitoring") {
    return {
      status: nextStatus,
      monitoringStartedAtIso: null,
      recheckAtIso: null,
    };
  }

  if (
    previous?.status === "monitoring" &&
    previous.monitoringStartedAtIso?.trim()
  ) {
    const monitoringStartedAtIso = previous.monitoringStartedAtIso.trim();
    return {
      status: "monitoring",
      monitoringStartedAtIso,
      recheckAtIso:
        previous.recheckAtIso?.trim() ??
        recheckAtFromMonitoringStart(monitoringStartedAtIso),
    };
  }

  return {
    status: "monitoring",
    monitoringStartedAtIso: nowIso,
    recheckAtIso: recheckAtFromMonitoringStart(nowIso),
  };
}

export function formatOffboardingRecheckLabel(recheckAtIso: string | null): string | null {
  if (!recheckAtIso?.trim()) return null;
  const parsed = Date.parse(recheckAtIso);
  if (Number.isNaN(parsed)) return null;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(parsed));
}

export function isOffboardingRecheckDue(recheckAtIso: string | null): boolean {
  if (!recheckAtIso?.trim()) return false;
  const parsed = Date.parse(recheckAtIso);
  if (Number.isNaN(parsed)) return false;
  return parsed <= Date.now();
}

/** Recheck is still in the future (monitoring window active). */
export function isOffboardingRecheckUpcoming(recheckAtIso: string | null): boolean {
  if (!recheckAtIso?.trim()) return false;
  const parsed = Date.parse(recheckAtIso);
  if (Number.isNaN(parsed)) return false;
  return parsed > Date.now();
}

/** Status dropdown on the active dashboard (includes synthetic action_ready). */
export type OffboardingReviewDashboardStatusFilter =
  | OffboardingReviewWorkflowStatus
  | "all"
  | "action_ready";

export type OffboardingReviewDashboardSort =
  | "recheck"
  | "last_task_created_desc"
  | "last_task_created_asc";

export type OffboardingReviewDashboardUserSortFields = {
  recheckAtIso: string | null;
  workflowStatus: OffboardingReviewWorkflowStatus;
  latestPromptCreatedAtIso: string | null;
  actionReady24h: boolean;
};

export type OffboardingReviewDashboardMode = "active" | "boot" | "cleared";

export type OffboardingReviewDashboardCounts = {
  active: number;
  boot: number;
  cleared: number;
};

export function offboardingReviewDashboardModeForStatus(
  status: OffboardingReviewWorkflowStatus,
): OffboardingReviewDashboardMode {
  if (status === "boot") return "boot";
  if (status === "cleared") return "cleared";
  return "active";
}

export function userBelongsOnOffboardingDashboard(
  user: { workflowStatus: OffboardingReviewWorkflowStatus },
  mode: OffboardingReviewDashboardMode,
): boolean {
  return offboardingReviewDashboardModeForStatus(user.workflowStatus) === mode;
}

export function isOffboardingReviewBootUser(user: {
  workflowStatus: OffboardingReviewWorkflowStatus;
}): boolean {
  return user.workflowStatus === "boot";
}

export function isOffboardingReviewClearedUser(user: {
  workflowStatus: OffboardingReviewWorkflowStatus;
}): boolean {
  return user.workflowStatus === "cleared";
}

export function isOffboardingReviewArchivedUser(user: {
  workflowStatus: OffboardingReviewWorkflowStatus;
}): boolean {
  return isOffboardingReviewBootUser(user) || isOffboardingReviewClearedUser(user);
}

export function partitionOffboardingReviewUsers<
  T extends { workflowStatus: OffboardingReviewWorkflowStatus },
>(users: T[]): { active: T[]; boot: T[]; cleared: T[] } {
  const active: T[] = [];
  const boot: T[] = [];
  const cleared: T[] = [];
  for (const user of users) {
    if (isOffboardingReviewBootUser(user)) boot.push(user);
    else if (isOffboardingReviewClearedUser(user)) cleared.push(user);
    else active.push(user);
  }
  return { active, boot, cleared };
}

export function offboardingReviewDashboardCounts<
  T extends { workflowStatus: OffboardingReviewWorkflowStatus },
>(users: T[]): OffboardingReviewDashboardCounts {
  const { active, boot, cleared } = partitionOffboardingReviewUsers(users);
  return {
    active: active.length,
    boot: boot.length,
    cleared: cleared.length,
  };
}

function lastTaskCreatedSortKey(iso: string | null): number {
  if (!iso) return Number.NEGATIVE_INFINITY;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

/** Users ready for action 24h+ after Slack thread creation (pending / thread_created only). */
export function compareOffboardingReviewUsersByActionReadyPriority(
  a: { actionReady24h: boolean },
  b: { actionReady24h: boolean },
): number {
  if (a.actionReady24h !== b.actionReady24h) return a.actionReady24h ? -1 : 1;
  return 0;
}

/** Users with a past-due recheck sort first (oldest recheck date at the very top). */
export function compareOffboardingReviewUsersByRecheckPriority(
  a: { recheckAtIso: string | null },
  b: { recheckAtIso: string | null },
): number {
  const aDue = isOffboardingRecheckDue(a.recheckAtIso);
  const bDue = isOffboardingRecheckDue(b.recheckAtIso);
  if (aDue !== bDue) return aDue ? -1 : 1;
  if (aDue && bDue && a.recheckAtIso && b.recheckAtIso) {
    return Date.parse(a.recheckAtIso) - Date.parse(b.recheckAtIso);
  }
  return 0;
}

function compareOffboardingReviewUsersByLastTaskCreated(
  a: { latestPromptCreatedAtIso: string | null },
  b: { latestPromptCreatedAtIso: string | null },
  sort: Extract<
    OffboardingReviewDashboardSort,
    "last_task_created_desc" | "last_task_created_asc"
  >,
): number {
  const aKey = lastTaskCreatedSortKey(a.latestPromptCreatedAtIso);
  const bKey = lastTaskCreatedSortKey(b.latestPromptCreatedAtIso);
  return sort === "last_task_created_desc" ? bKey - aKey : aKey - bKey;
}

/** Archived-status users sort to the bottom; others follow the selected sort mode. */
export function compareOffboardingReviewUsersForDashboard(
  a: OffboardingReviewDashboardUserSortFields,
  b: OffboardingReviewDashboardUserSortFields,
  sort: OffboardingReviewDashboardSort = "recheck",
): number {
  const aArchived = isOffboardingReviewArchivedUser(a);
  const bArchived = isOffboardingReviewArchivedUser(b);
  if (aArchived !== bArchived) return aArchived ? 1 : -1;
  if (aArchived && bArchived && a.workflowStatus !== b.workflowStatus) {
    if (a.workflowStatus === "boot") return 1;
    if (b.workflowStatus === "boot") return -1;
  }

  if (sort === "last_task_created_desc" || sort === "last_task_created_asc") {
    const byLastTask = compareOffboardingReviewUsersByLastTaskCreated(a, b, sort);
    if (byLastTask !== 0) return byLastTask;
    const byAction = compareOffboardingReviewUsersByActionReadyPriority(a, b);
    if (byAction !== 0) return byAction;
    return compareOffboardingReviewUsersByRecheckPriority(a, b);
  }

  const byRecheck = compareOffboardingReviewUsersByRecheckPriority(a, b);
  if (byRecheck !== 0) return byRecheck;
  return compareOffboardingReviewUsersByActionReadyPriority(a, b);
}

export function sortOffboardingReviewUsersByRecheckPriority<
  T extends { recheckAtIso: string | null },
>(users: T[]): T[] {
  return users
    .map((user, index) => ({ user, index }))
    .sort((a, b) => {
      const cmp = compareOffboardingReviewUsersByRecheckPriority(a.user, b.user);
      return cmp !== 0 ? cmp : a.index - b.index;
    })
    .map(({ user }) => user);
}

export function sortOffboardingReviewUsersForDashboard<
  T extends OffboardingReviewDashboardUserSortFields,
>(users: T[], sort: OffboardingReviewDashboardSort = "recheck"): T[] {
  return users
    .map((user, index) => ({ user, index }))
    .sort((a, b) => {
      const cmp = compareOffboardingReviewUsersForDashboard(a.user, b.user, sort);
      return cmp !== 0 ? cmp : a.index - b.index;
    })
    .map(({ user }) => user);
}

/** Workflow statuses shown on the active review dashboard (excludes boot/cleared). */
export const OFFBOARDING_REVIEW_ACTIVE_DASHBOARD_STATUSES = [
  "pending",
  "thread_created",
  "monitoring",
] as const satisfies readonly OffboardingReviewWorkflowStatus[];

export type OffboardingReviewActiveDashboardStatus =
  (typeof OFFBOARDING_REVIEW_ACTIVE_DASHBOARD_STATUSES)[number];

export function offboardingReviewStatusesForDashboardMode(
  mode: OffboardingReviewDashboardMode,
): OffboardingReviewWorkflowStatus[] {
  if (mode === "boot") return ["boot"];
  if (mode === "cleared") return ["cleared"];
  return [...OFFBOARDING_REVIEW_ACTIVE_DASHBOARD_STATUSES];
}

export function offboardingReviewDashboardHasStatusFilter(
  mode: OffboardingReviewDashboardMode,
): boolean {
  return offboardingReviewStatusesForDashboardMode(mode).length > 1;
}

export function filterOffboardingReviewUsersByWorkflowStatus<
  T extends { workflowStatus: OffboardingReviewWorkflowStatus },
>(users: T[], status: OffboardingReviewWorkflowStatus | null): T[] {
  if (!status) return users;
  return users.filter((user) => user.workflowStatus === status);
}

export function filterOffboardingReviewUsersByDashboardStatus<
  T extends { workflowStatus: OffboardingReviewWorkflowStatus; actionReady24h: boolean },
>(
  users: T[],
  filter: OffboardingReviewDashboardStatusFilter,
): T[] {
  if (filter === "all") return users;
  if (filter === "action_ready") {
    return users.filter((user) => user.actionReady24h);
  }
  return users.filter((user) => user.workflowStatus === filter);
}

export function countOffboardingReviewUsersByWorkflowStatus<
  T extends { workflowStatus: OffboardingReviewWorkflowStatus },
>(
  users: T[],
  statuses: readonly OffboardingReviewWorkflowStatus[],
): Record<OffboardingReviewWorkflowStatus, number> {
  const counts = Object.fromEntries(
    OFFBOARDING_REVIEW_WORKFLOW_STATUSES.map((status) => [status, 0]),
  ) as Record<OffboardingReviewWorkflowStatus, number>;
  for (const user of users) {
    counts[user.workflowStatus] += 1;
  }
  for (const status of OFFBOARDING_REVIEW_WORKFLOW_STATUSES) {
    if (!statuses.includes(status)) counts[status] = 0;
  }
  return counts;
}

export function countOffboardingReviewUsersByDashboardStatus<
  T extends { workflowStatus: OffboardingReviewWorkflowStatus; actionReady24h: boolean },
>(
  users: T[],
  statuses: readonly OffboardingReviewWorkflowStatus[],
): Record<OffboardingReviewDashboardStatusFilter, number> {
  const workflowCounts = countOffboardingReviewUsersByWorkflowStatus(users, statuses);
  const counts: Record<OffboardingReviewDashboardStatusFilter, number> = {
    all: users.length,
    action_ready: users.filter((user) => user.actionReady24h).length,
    ...workflowCounts,
  };
  return counts;
}
