import type {
  SeniorReviewFlagPerson,
  SeniorReviewFlagReason,
  SeniorReviewFlagRow,
  SeniorReviewFlagStatus,
  SeniorReviewFlagTask,
  SeniorReviewFlagWriterAggregate,
  SeniorReviewFlagFlaggerAggregate,
  SeniorReviewFlagFleetFeedbackCache,
  SeniorReviewFlagFlaggerSortColumn,
  SeniorReviewFlagSortDirection,
  SeniorReviewFlagsBucket,
  SeniorReviewFlagsSnapshot,
} from "@/lib/senior-review-flags-types";
import { fleetDashboardTaskUrl } from "@/lib/fleet-expert-profile-url";
import {
  isTryoutsImportProject,
  TRYOUTS_PROJECT_SLUG,
} from "@/lib/task-project";

const REASON_LABELS: Record<string, string> = {
  ai_generated: "AI generated",
  repeatedly_ignores_qa_feedback: "Repeatedly ignores QA feedback",
  high_task_rejection_rate: "High rate of rejection on tasks",
  poor_feedback_from_previous_qa: "Poor feedback from previous QA",
  possible_duplicate: "Possible duplicate",
  other: "Other",
};

export function seniorReviewFlagReasonLabel(reason: SeniorReviewFlagReason): string {
  const key = reason?.trim() ?? "";
  return REASON_LABELS[key] ?? key.replace(/_/g, " ");
}

function readPerson(value: unknown): SeniorReviewFlagPerson {
  if (!value || typeof value !== "object") {
    return { id: null, fullName: null, email: null };
  }
  const row = value as Record<string, unknown>;
  return {
    id: typeof row.id === "string" ? row.id : null,
    fullName:
      typeof row.full_name === "string"
        ? row.full_name.trim() || null
        : typeof row.display_name === "string"
          ? row.display_name.trim() || null
          : null,
    email: typeof row.email === "string" ? row.email.trim() || null : null,
  };
}

function promptPreviewFromTask(task: Record<string, unknown>): string | null {
  const versions = task.eval_task_versions;
  if (!Array.isArray(versions) || versions.length === 0) return null;
  const latest = versions[versions.length - 1];
  if (!latest || typeof latest !== "object") return null;
  const prompt = (latest as Record<string, unknown>).prompt;
  if (typeof prompt !== "string" || !prompt.trim()) return null;
  const trimmed = prompt.trim();
  return trimmed.length <= 320 ? trimmed : `${trimmed.slice(0, 319)}…`;
}

function projectSlugFromName(name: string | null | undefined): string | null {
  const trimmed = name?.trim();
  if (!trimmed) return null;
  const slug = trimmed
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "");
  return slug || null;
}

function textIndicatesTryoutsProject(value: string | null | undefined): boolean {
  const text = value?.trim().toLowerCase() ?? "";
  if (!text) return false;
  if (text === TRYOUTS_PROJECT_SLUG) return true;
  return /\btryouts?\b/.test(text);
}

/**
 * Exclude onboarding / tryout-cohort tasks.
 * Fleet tryouts use cohort project names like "Fleet Tryouts June" (env may be quickbooks, etc.).
 */
export function isSeniorReviewFlagTryoutsTask(
  task: Pick<SeniorReviewFlagTask, "projectKey" | "projectName">,
): boolean {
  if (isTryoutsImportProject(task.projectKey)) return true;
  if (textIndicatesTryoutsProject(task.projectKey)) return true;
  if (textIndicatesTryoutsProject(task.projectName)) return true;
  const nameSlug = projectSlugFromName(task.projectName);
  if (nameSlug === TRYOUTS_PROJECT_SLUG) return true;
  if (nameSlug && /\btryouts?\b/.test(nameSlug.replace(/-/g, " "))) return true;
  return false;
}

function normalizeTask(value: unknown): SeniorReviewFlagTask | null {
  if (!value || typeof value !== "object") return null;
  const task = value as Record<string, unknown>;
  const id = typeof task.id === "string" ? task.id : null;
  if (!id) return null;

  const target = task.task_project_target;
  let projectName: string | null = null;
  let projectKey: string | null = null;
  if (target && typeof target === "object") {
    const project = (target as Record<string, unknown>).project;
    if (project && typeof project === "object") {
      const projectRow = project as Record<string, unknown>;
      const name = projectRow.name;
      if (typeof name === "string" && name.trim()) projectName = name.trim();
      const key = projectRow.project_key;
      if (typeof key === "string" && key.trim()) projectKey = key.trim();
    }
  }

  const versions = task.eval_task_versions;
  let envKey: string | null = null;
  if (Array.isArray(versions) && versions.length > 0) {
    const latest = versions[versions.length - 1];
    if (latest && typeof latest === "object") {
      const ek = (latest as Record<string, unknown>).env_key;
      if (typeof ek === "string" && ek.trim()) envKey = ek.trim();
    }
  }

  const normalized: SeniorReviewFlagTask = {
    id,
    key: typeof task.key === "string" ? task.key : null,
    lifecycleStatus:
      typeof task.task_lifecycle_status === "string"
        ? task.task_lifecycle_status
        : null,
    projectName,
    projectKey,
    envKey,
    promptPreview: promptPreviewFromTask(task),
    creator: readPerson(task.creator),
  };

  if (isSeniorReviewFlagTryoutsTask(normalized)) return null;

  return normalized;
}

export function normalizeSeniorReviewFlagRow(
  raw: unknown,
  status: SeniorReviewFlagStatus,
): SeniorReviewFlagRow | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === "string" ? row.id : null;
  const taskId = typeof row.task_id === "string" ? row.task_id : null;
  if (!id || !taskId) return null;

  const task = normalizeTask(row.task);
  if (!task) return null;

  const reason =
    typeof row.reason === "string" && row.reason.trim()
      ? row.reason.trim()
      : "other";

  return {
    id,
    taskId,
    status,
    reason,
    reasonLabel: seniorReviewFlagReasonLabel(reason),
    note: typeof row.note === "string" && row.note.trim() ? row.note.trim() : null,
    resolution:
      typeof row.resolution === "string" && row.resolution.trim()
        ? row.resolution.trim()
        : null,
    resolutionNote:
      typeof row.resolution_note === "string" && row.resolution_note.trim()
        ? row.resolution_note.trim()
        : null,
    createdAtIso:
      typeof row.created_at === "string" ? row.created_at : new Date(0).toISOString(),
    resolvedAtIso:
      typeof row.resolved_at === "string" && row.resolved_at.trim()
        ? row.resolved_at.trim()
        : null,
    flagger: readPerson(row.flagger),
    resolver: row.resolver ? readPerson(row.resolver) : null,
    task,
  };
}

function normalizeBucket(
  raw: unknown,
  status: SeniorReviewFlagStatus,
): SeniorReviewFlagsBucket {
  if (!raw || typeof raw !== "object") {
    return { flags: [], totalCount: 0 };
  }
  const row = raw as Record<string, unknown>;
  const flagsRaw = Array.isArray(row.flags) ? row.flags : [];
  const flags = flagsRaw
    .map((item) => normalizeSeniorReviewFlagRow(item, status))
    .filter((item): item is SeniorReviewFlagRow => item != null);
  return { flags, totalCount: flags.length };
}

export function normalizeSeniorReviewFlagsSnapshot(raw: unknown): SeniorReviewFlagsSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const teamIds = Array.isArray(row.teamIds)
    ? row.teamIds.filter((id): id is string => typeof id === "string" && !!id.trim())
    : [];

  return {
    fetchedAtIso:
      typeof row.fetchedAtIso === "string"
        ? row.fetchedAtIso
        : new Date(0).toISOString(),
    source: typeof row.source === "string" ? row.source : null,
    teamIds,
    pending: normalizeBucket(row.pending, "pending"),
    confirmed: normalizeBucket(row.confirmed, "confirmed"),
    dismissed: normalizeBucket(row.dismissed, "dismissed"),
  };
}

/** Prefer Fleet task key for offboarding links; fall back to eval task id. */
export function offboardingRelevantTaskIdFromFlag(flag: SeniorReviewFlagRow): string {
  const key = flag.task.key?.trim();
  if (key) return key;
  const taskId = flag.task.id?.trim();
  if (taskId) return taskId;
  return flag.taskId.trim();
}

export function collectSeniorReviewFlagTaskIdsForPerson(
  snapshot: SeniorReviewFlagsSnapshot,
  person: { id: string | null; email: string | null },
  role: "task_author" | "qa_flagger",
  statuses: SeniorReviewFlagStatus[] = ["pending", "confirmed", "dismissed"],
): string[] {
  const personKey = seniorReviewWriterStorageKey(person);
  if (!personKey) return [];

  const ids = new Set<string>();
  for (const status of statuses) {
    for (const flag of snapshot[status].flags) {
      const flagPerson = role === "qa_flagger" ? flag.flagger : flag.task.creator;
      if (seniorReviewWriterStorageKey(flagPerson) !== personKey) continue;
      ids.add(offboardingRelevantTaskIdFromFlag(flag));
    }
  }
  return [...ids];
}

export function fleetTaskUrl(taskKey: string | null, taskId: string): string {
  const id = taskId.trim() || taskKey?.trim() || "";
  if (!id) {
    throw new Error("Task id is required.");
  }
  return fleetDashboardTaskUrl(id);
}

export function seniorReviewFlagsSummary(snapshot: SeniorReviewFlagsSnapshot): {
  pending: number;
  confirmed: number;
  dismissed: number;
  total: number;
} {
  return {
    pending: snapshot.pending.totalCount,
    confirmed: snapshot.confirmed.totalCount,
    dismissed: snapshot.dismissed.totalCount,
    total:
      snapshot.pending.totalCount +
      snapshot.confirmed.totalCount +
      snapshot.dismissed.totalCount,
  };
}

export function seniorReviewWriterStorageKey(person: {
  id: string | null;
  email: string | null;
}): string | null {
  const id = person.id?.trim();
  if (id) return `id:${id.toLowerCase()}`;
  const email = person.email?.trim().toLowerCase();
  if (email) return `email:${email}`;
  return null;
}

function seniorReviewWriterKey(flag: SeniorReviewFlagRow): string | null {
  return seniorReviewWriterStorageKey(flag.task.creator);
}

function seniorReviewFlaggerKey(flag: SeniorReviewFlagRow): string | null {
  return seniorReviewWriterStorageKey(flag.flagger);
}

export function feedbackCountForSeniorReviewPerson(
  countsByKey: Readonly<Record<string, number>>,
  person: {
    id?: string | null;
    email?: string | null;
    fullName?: string | null;
  },
): number {
  const id = person.id?.trim().toLowerCase();
  if (id) return countsByKey[`id:${id}`] ?? 0;
  const email = person.email?.trim().toLowerCase();
  if (email) return countsByKey[`email:${email}`] ?? 0;
  const name = person.fullName?.trim().toLowerCase();
  if (name) return countsByKey[`name:${name}`] ?? 0;
  return 0;
}

export function collectSeniorReviewFlagFlaggers(
  snapshot: SeniorReviewFlagsSnapshot,
  statuses: SeniorReviewFlagStatus[] = ["pending", "confirmed", "dismissed"],
): Omit<
  SeniorReviewFlagFlaggerAggregate,
  "feedbackCount" | "feedbackFetchedAtIso" | "flagRatePercent"
>[] {
  const byKey = new Map<
    string,
    Omit<
      SeniorReviewFlagFlaggerAggregate,
      "feedbackCount" | "feedbackFetchedAtIso" | "flagRatePercent"
    >
  >();

  for (const status of statuses) {
    for (const flag of snapshot[status].flags) {
      const key = seniorReviewFlaggerKey(flag);
      if (!key) continue;

      let row = byKey.get(key);
      if (!row) {
        row = {
          flaggerId: flag.flagger.id,
          fullName: flag.flagger.fullName,
          email: flag.flagger.email,
          flagCount: 0,
          pendingCount: 0,
          confirmedCount: 0,
          dismissedCount: 0,
        };
        byKey.set(key, row);
      }

      row.flagCount += 1;
      if (status === "pending") row.pendingCount += 1;
      if (status === "confirmed") row.confirmedCount += 1;
      if (status === "dismissed") row.dismissedCount += 1;

      if (!row.flaggerId && flag.flagger.id) row.flaggerId = flag.flagger.id;
      if (!row.fullName && flag.flagger.fullName) row.fullName = flag.flagger.fullName;
      if (!row.email && flag.flagger.email) row.email = flag.flagger.email;
    }
  }

  return [...byKey.values()].sort((a, b) => {
    if (b.flagCount !== a.flagCount) return b.flagCount - a.flagCount;
    const nameA = (a.fullName ?? a.email ?? "").toLowerCase();
    const nameB = (b.fullName ?? b.email ?? "").toLowerCase();
    return nameA.localeCompare(nameB);
  });
}

export function seniorReviewFlaggerFlagRatePercent(
  flagCount: number,
  feedbackCount: number | null,
): number | null {
  if (feedbackCount == null || feedbackCount <= 0) return null;
  return Math.round((flagCount / feedbackCount) * 1000) / 10;
}

export function attachFleetFeedbackCountsToFlaggers(
  flaggers: Omit<
    SeniorReviewFlagFlaggerAggregate,
    "feedbackCount" | "feedbackFetchedAtIso" | "flagRatePercent"
  >[],
  fleetFeedbackByUserId: Readonly<Record<string, SeniorReviewFlagFleetFeedbackCache>>,
): SeniorReviewFlagFlaggerAggregate[] {
  return flaggers.map((row) => {
    const userId = row.flaggerId?.trim().toLowerCase();
    const cached = userId ? fleetFeedbackByUserId[userId] : undefined;
    const feedbackCount = cached?.feedbackCount ?? null;
    return {
      ...row,
      feedbackCount,
      feedbackFetchedAtIso: cached?.fetchedAtIso ?? null,
      flagRatePercent: seniorReviewFlaggerFlagRatePercent(row.flagCount, feedbackCount),
    };
  });
}

function seniorReviewFlaggerDisplayName(
  row: Pick<SeniorReviewFlagFlaggerAggregate, "fullName" | "email">,
): string {
  return (row.fullName ?? row.email ?? "").toLowerCase();
}

function compareSeniorReviewFlaggerNames(
  a: Pick<SeniorReviewFlagFlaggerAggregate, "fullName" | "email">,
  b: Pick<SeniorReviewFlagFlaggerAggregate, "fullName" | "email">,
): number {
  return seniorReviewFlaggerDisplayName(a).localeCompare(seniorReviewFlaggerDisplayName(b));
}

function compareNullableNumbers(
  a: number | null,
  b: number | null,
  direction: SeniorReviewFlagSortDirection,
): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  const dir = direction === "asc" ? 1 : -1;
  return (a - b) * dir;
}

export function defaultSeniorReviewFlagFlaggerSortDirection(
  column: SeniorReviewFlagFlaggerSortColumn,
): SeniorReviewFlagSortDirection {
  return column === "flagger" ? "asc" : "desc";
}

export function sortSeniorReviewFlagFlaggers(
  flaggers: SeniorReviewFlagFlaggerAggregate[],
  column: SeniorReviewFlagFlaggerSortColumn,
  direction: SeniorReviewFlagSortDirection,
): SeniorReviewFlagFlaggerAggregate[] {
  const dir = direction === "asc" ? 1 : -1;

  return [...flaggers].sort((a, b) => {
    let primary = 0;
    switch (column) {
      case "flagger":
        primary = compareSeniorReviewFlaggerNames(a, b) * dir;
        break;
      case "flagCount":
        primary = (a.flagCount - b.flagCount) * dir;
        break;
      case "pendingCount":
        primary = (a.pendingCount - b.pendingCount) * dir;
        break;
      case "confirmedCount":
        primary = (a.confirmedCount - b.confirmedCount) * dir;
        break;
      case "dismissedCount":
        primary = (a.dismissedCount - b.dismissedCount) * dir;
        break;
      case "feedbackCount":
        primary = compareNullableNumbers(a.feedbackCount, b.feedbackCount, direction);
        break;
      case "flagRatePercent":
        primary = compareNullableNumbers(a.flagRatePercent, b.flagRatePercent, direction);
        break;
    }
    if (primary !== 0) return primary;
    if (b.flagCount !== a.flagCount) return b.flagCount - a.flagCount;
    return compareSeniorReviewFlaggerNames(a, b);
  });
}

export function collectSeniorReviewFlagWriters(
  snapshot: SeniorReviewFlagsSnapshot,
  statuses: SeniorReviewFlagStatus[],
  options?: { reasons?: SeniorReviewFlagReason[] },
): SeniorReviewFlagWriterAggregate[] {
  const reasonFilter =
    options?.reasons && options.reasons.length > 0
      ? new Set(
          options.reasons
            .map((reason) => reason?.trim())
            .filter((reason): reason is string => Boolean(reason)),
        )
      : null;

  const byKey = new Map<string, SeniorReviewFlagWriterAggregate>();

  for (const status of statuses) {
    const bucket = snapshot[status];
    for (const flag of bucket.flags) {
      if (reasonFilter && !reasonFilter.has(flag.reason)) continue;

      const key = seniorReviewWriterKey(flag);
      if (!key) continue;

      let row = byKey.get(key);
      if (!row) {
        row = {
          creatorId: flag.task.creator.id,
          fullName: flag.task.creator.fullName,
          email: flag.task.creator.email,
          flagCount: 0,
          statuses: [],
          reasonLabels: [],
          taskKeys: [],
          relevantTaskIds: [],
        };
        byKey.set(key, row);
      }

      row.flagCount += 1;
      if (!row.statuses.includes(status)) row.statuses.push(status);
      if (!row.reasonLabels.includes(flag.reasonLabel)) {
        row.reasonLabels.push(flag.reasonLabel);
      }
      const taskKey = flag.task.key?.trim();
      if (taskKey && !row.taskKeys.includes(taskKey)) {
        row.taskKeys.push(taskKey);
      }
      const relevantTaskId = offboardingRelevantTaskIdFromFlag(flag);
      if (relevantTaskId && !row.relevantTaskIds.includes(relevantTaskId)) {
        row.relevantTaskIds.push(relevantTaskId);
      }
      if (!row.creatorId && flag.task.creator.id) {
        row.creatorId = flag.task.creator.id;
      }
      if (!row.fullName && flag.task.creator.fullName) {
        row.fullName = flag.task.creator.fullName;
      }
      if (!row.email && flag.task.creator.email) {
        row.email = flag.task.creator.email;
      }
    }
  }

  return [...byKey.values()].sort((a, b) => {
    const nameA = (a.fullName ?? a.email ?? "").toLowerCase();
    const nameB = (b.fullName ?? b.email ?? "").toLowerCase();
    return nameA.localeCompare(nameB) || b.flagCount - a.flagCount;
  });
}
