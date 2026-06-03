import type {
  SeniorReviewFlagPerson,
  SeniorReviewFlagReason,
  SeniorReviewFlagRow,
  SeniorReviewFlagStatus,
  SeniorReviewFlagWriterAggregate,
  SeniorReviewFlagsBucket,
  SeniorReviewFlagsSnapshot,
} from "@/lib/senior-review-flags-types";

const REASON_LABELS: Record<string, string> = {
  ai_generated: "AI generated",
  repeatedly_ignores_qa_feedback: "Repeatedly ignores QA feedback",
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

function normalizeTask(value: unknown): SeniorReviewFlagRow["task"] | null {
  if (!value || typeof value !== "object") return null;
  const task = value as Record<string, unknown>;
  const id = typeof task.id === "string" ? task.id : null;
  if (!id) return null;

  const target = task.task_project_target;
  let projectName: string | null = null;
  if (target && typeof target === "object") {
    const project = (target as Record<string, unknown>).project;
    if (project && typeof project === "object") {
      const name = (project as Record<string, unknown>).name;
      if (typeof name === "string" && name.trim()) projectName = name.trim();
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

  return {
    id,
    key: typeof task.key === "string" ? task.key : null,
    lifecycleStatus:
      typeof task.task_lifecycle_status === "string"
        ? task.task_lifecycle_status
        : null,
    projectName,
    envKey,
    promptPreview: promptPreviewFromTask(task),
    creator: readPerson(task.creator),
  };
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
  const totalCount =
    typeof row.totalCount === "number" && Number.isFinite(row.totalCount)
      ? row.totalCount
      : flags.length;
  return { flags, totalCount };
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

export function fleetTaskUrl(taskKey: string | null, taskId: string): string {
  if (taskKey?.trim()) {
    return `https://fleetai.com/work/problems?task=${encodeURIComponent(taskKey.trim())}`;
  }
  return `https://fleetai.com/work/problems?taskId=${encodeURIComponent(taskId)}`;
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

export function collectSeniorReviewFlagWriters(
  snapshot: SeniorReviewFlagsSnapshot,
  statuses: SeniorReviewFlagStatus[],
): SeniorReviewFlagWriterAggregate[] {
  const byKey = new Map<string, SeniorReviewFlagWriterAggregate>();

  for (const status of statuses) {
    const bucket = snapshot[status];
    for (const flag of bucket.flags) {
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
