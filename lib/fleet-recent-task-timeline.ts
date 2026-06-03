export type FleetTaskVersionItem = {
  kind: "version";
  versionNo: number | null;
  versionId: string;
  createdAt: string | null;
  envKey: string | null;
  prompt: string | null;
  metadata: unknown;
};

export type FleetTaskFeedbackItem = {
  kind: "feedback";
  id: number;
  createdAt: string | null;
  feedbackContent: string | null;
  isPositive: boolean;
  isAdmin: boolean;
  isSystem: boolean;
  createdBy: string | null;
  rejectionReasonLabel: string | null;
  promptQualityRating: string | null;
};

export type FleetRecentTaskTimelineEntry =
  | FleetTaskVersionItem
  | FleetTaskFeedbackItem;

function parseTimestamp(iso: string | null | undefined): number {
  if (!iso) return 0;
  const value = Date.parse(iso);
  return Number.isFinite(value) ? value : 0;
}

function sortVersions(versions: FleetTaskVersionItem[]): FleetTaskVersionItem[] {
  return [...versions].sort((a, b) => {
    const versionDiff = (a.versionNo ?? 0) - (b.versionNo ?? 0);
    if (versionDiff !== 0) return versionDiff;
    return parseTimestamp(a.createdAt) - parseTimestamp(b.createdAt);
  });
}

function sortFeedback(feedback: FleetTaskFeedbackItem[]): FleetTaskFeedbackItem[] {
  return [...feedback].sort(
    (a, b) => parseTimestamp(a.createdAt) - parseTimestamp(b.createdAt),
  );
}

/** Interleave QA feedback chronologically after the version it follows. */
export function buildTaskVersionFeedbackTimeline(
  versions: FleetTaskVersionItem[],
  feedback: FleetTaskFeedbackItem[],
): FleetRecentTaskTimelineEntry[] {
  const sortedVersions = sortVersions(versions);
  const sortedFeedback = sortFeedback(feedback);

  const feedbackAfterVersion = new Map<number, FleetTaskFeedbackItem[]>();
  const beforeFirst: FleetTaskFeedbackItem[] = [];

  for (const item of sortedFeedback) {
    const feedbackTs = parseTimestamp(item.createdAt);
    let anchorIdx = -1;

    for (let i = sortedVersions.length - 1; i >= 0; i--) {
      const version = sortedVersions[i]!;
      const versionTs = parseTimestamp(version.createdAt);
      if (versionTs > 0 && versionTs <= feedbackTs) {
        anchorIdx = i;
        break;
      }
    }

    if (anchorIdx === -1) {
      beforeFirst.push(item);
      continue;
    }

    const bucket = feedbackAfterVersion.get(anchorIdx) ?? [];
    bucket.push(item);
    feedbackAfterVersion.set(anchorIdx, bucket);
  }

  const timeline: FleetRecentTaskTimelineEntry[] = [...beforeFirst];
  sortedVersions.forEach((version, index) => {
    timeline.push(version);
    const attached = feedbackAfterVersion.get(index);
    if (attached?.length) timeline.push(...attached);
  });

  return timeline;
}

export function rejectionReasonFromFeedbackData(
  feedbackData: unknown,
): string | null {
  if (!feedbackData || typeof feedbackData !== "object") return null;
  const record = feedbackData as Record<string, unknown>;
  const label = record.rejection_reason_label;
  if (typeof label === "string" && label.trim()) return label.trim();
  const labels = record.rejection_reason_labels;
  if (Array.isArray(labels)) {
    const first = labels.find((entry) => typeof entry === "string" && entry.trim());
    if (typeof first === "string") return first.trim();
  }
  return null;
}

export function promptQualityRatingFromFeedbackData(
  feedbackData: unknown,
): string | null {
  if (!feedbackData || typeof feedbackData !== "object") return null;
  const rating = (feedbackData as Record<string, unknown>).prompt_quality_rating;
  return typeof rating === "string" && rating.trim() ? rating.trim() : null;
}
