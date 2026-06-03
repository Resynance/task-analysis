import type {
  OpenclawIssueStatus,
  OpenclawTrackedIssue,
} from "@/lib/openclaw-issue-tracker-types";

export function slugFromIssueTitle(title: string): string {
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || `issue-${Date.now()}`;
}

export function ensureUniqueIssueId(
  baseId: string,
  existingIds: Set<string>,
): string {
  const normalized = baseId.trim().toLowerCase();
  if (!existingIds.has(normalized)) return normalized;
  let n = 2;
  while (existingIds.has(`${normalized}-${n}`)) n += 1;
  return `${normalized}-${n}`;
}

/**
 * After a Slack/LLM pass, re-apply operator locks:
 * - `statusLocked` issues keep their prior status
 * - `manualOrigin` issues stay in the list even if the model omitted them
 */
export function applyManualIssueOverrides(
  priorIssues: OpenclawTrackedIssue[],
  slackIssues: OpenclawTrackedIssue[],
): OpenclawTrackedIssue[] {
  const priorById = new Map(priorIssues.map((issue) => [issue.id, issue]));
  const merged = new Map<string, OpenclawTrackedIssue>();

  for (const slackIssue of slackIssues) {
    const prior = priorById.get(slackIssue.id);
    if (prior?.statusLocked) {
      merged.set(slackIssue.id, {
        ...slackIssue,
        status: prior.status,
        statusLocked: true,
        manualOrigin: prior.manualOrigin,
      });
    } else {
      merged.set(slackIssue.id, {
        ...slackIssue,
        statusLocked: prior?.statusLocked,
        manualOrigin: prior?.manualOrigin,
      });
    }
  }

  for (const prior of priorIssues) {
    if (prior.manualOrigin && !merged.has(prior.id)) {
      merged.set(prior.id, prior);
    }
  }

  return [...merged.values()];
}

export function mergeIssueUpdate(
  existing: OpenclawTrackedIssue,
  patch: {
    title?: string;
    description?: string;
    status?: OpenclawIssueStatus;
    notes?: string | null;
    reportedBy?: string | null;
  },
): OpenclawTrackedIssue {
  const nowIso = new Date().toISOString();
  const statusChanged =
    patch.status != null && patch.status !== existing.status;

  return {
    ...existing,
    title: patch.title?.trim() || existing.title,
    description: patch.description?.trim() || existing.description,
    status: patch.status ?? existing.status,
    notes: patch.notes !== undefined ? patch.notes?.trim() || null : existing.notes,
    reportedBy:
      patch.reportedBy !== undefined
        ? patch.reportedBy?.trim() || null
        : existing.reportedBy,
    lastUpdatedAtIso: nowIso,
    statusLocked: existing.statusLocked || statusChanged,
  };
}

export function buildManualIssue(input: {
  id: string;
  title: string;
  description: string;
  status: OpenclawIssueStatus;
  notes?: string | null;
  reportedBy?: string | null;
}): OpenclawTrackedIssue {
  const nowIso = new Date().toISOString();
  return {
    id: input.id,
    title: input.title.trim(),
    description: input.description.trim(),
    status: input.status,
    reportedAtIso: nowIso,
    lastUpdatedAtIso: nowIso,
    reportedBy: input.reportedBy?.trim() || null,
    sourceMessageTs: [],
    notes: input.notes?.trim() || null,
    manualOrigin: true,
    statusLocked: true,
  };
}
