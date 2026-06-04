/** Client-safe types and helpers for first-draft (v1) writer AHT by environment. */

export function problemCreationTimeSecondsFromMetadata(
  metadata: unknown,
): number | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return null;
  }
  const value = (metadata as Record<string, unknown>).problem_creation_time;
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

export type FleetExpertFirstDraftAhtBucket = {
  /** Stable grouping key (project_key, else env_key). */
  groupKey: string;
  /** Display label (project name when available). */
  label: string;
  avgCreationTimeSeconds: number;
  taskCount: number;
};

export type FleetExpertFirstDraftAhtSample = {
  taskId: string;
  envKey: string | null;
  projectKey: string | null;
  projectName: string | null;
  creationTimeSeconds: number;
};

export function firstDraftAhtGroupKey(input: {
  envKey: string | null;
  projectKey: string | null;
}): string {
  const projectKey = input.projectKey?.trim().toLowerCase();
  if (projectKey) return projectKey;
  const envKey = input.envKey?.trim().toLowerCase();
  if (envKey) return envKey;
  return "unknown";
}

export function firstDraftAhtGroupLabel(input: {
  envKey: string | null;
  projectKey: string | null;
  projectName: string | null;
}): string {
  const projectName = input.projectName?.trim();
  if (projectName) return projectName;

  const projectKey = input.projectKey?.trim();
  if (projectKey) return formatSlugLabel(projectKey);

  const envKey = input.envKey?.trim();
  if (envKey) return formatSlugLabel(envKey);

  return "Unknown";
}

function formatSlugLabel(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function computeFirstDraftAhtByEnvironment(
  samples: FleetExpertFirstDraftAhtSample[],
): FleetExpertFirstDraftAhtBucket[] {
  const byGroup = new Map<
    string,
    { label: string; totalSeconds: number; taskCount: number }
  >();

  for (const sample of samples) {
    const groupKey = firstDraftAhtGroupKey({
      envKey: sample.envKey,
      projectKey: sample.projectKey,
    });
    const label = firstDraftAhtGroupLabel({
      envKey: sample.envKey,
      projectKey: sample.projectKey,
      projectName: sample.projectName,
    });
    const existing = byGroup.get(groupKey);
    if (existing) {
      existing.totalSeconds += sample.creationTimeSeconds;
      existing.taskCount += 1;
    } else {
      byGroup.set(groupKey, {
        label,
        totalSeconds: sample.creationTimeSeconds,
        taskCount: 1,
      });
    }
  }

  return [...byGroup.entries()]
    .map(([groupKey, bucket]) => ({
      groupKey,
      label: bucket.label,
      avgCreationTimeSeconds: bucket.totalSeconds / bucket.taskCount,
      taskCount: bucket.taskCount,
    }))
    .sort((a, b) => b.taskCount - a.taskCount || a.label.localeCompare(b.label));
}

export function overallFirstDraftAhtSeconds(
  buckets: FleetExpertFirstDraftAhtBucket[],
): number | null {
  if (buckets.length === 0) return null;
  let totalSeconds = 0;
  let taskCount = 0;
  for (const bucket of buckets) {
    totalSeconds += bucket.avgCreationTimeSeconds * bucket.taskCount;
    taskCount += bucket.taskCount;
  }
  return taskCount > 0 ? totalSeconds / taskCount : null;
}

export function formatFirstDraftAhtBucketLine(
  bucket: FleetExpertFirstDraftAhtBucket,
  formatDuration: (seconds: number | null) => string,
): string {
  return `${bucket.label}: ${formatDuration(bucket.avgCreationTimeSeconds)} (${bucket.taskCount})`;
}
