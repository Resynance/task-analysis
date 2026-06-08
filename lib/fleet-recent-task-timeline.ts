export type FleetTaskVersionItem = {
  kind: "version";
  versionNo: number | null;
  versionId: string;
  createdAt: string | null;
  envKey: string | null;
  prompt: string | null;
  metadata: unknown;
  /** Fleet UI "Writer notes" on a resubmitted revision. */
  resubmissionNotes: string | null;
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
  attemptedActions: string | null;
  taskFeedbackDetail: string | null;
  generalFeedback: string | null;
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

export function stringFieldFromFeedbackData(
  feedbackData: unknown,
  key: string,
): string | null {
  if (!feedbackData || typeof feedbackData !== "object") return null;
  const value = (feedbackData as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parseMetadataRecord(metadata: unknown): Record<string, unknown> | null {
  if (typeof metadata === "string") {
    const trimmed = metadata.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
    return null;
  }
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return null;
  }
  return metadata as Record<string, unknown>;
}

function stringFieldFromMetadataRecord(
  record: Record<string, unknown>,
  keys: readonly string[],
): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function stringFieldFromMetadataDeep(
  metadata: unknown,
  keys: readonly string[],
  maxDepth = 3,
): string | null {
  const record = parseMetadataRecord(metadata);
  if (!record) return null;

  const direct = stringFieldFromMetadataRecord(record, keys);
  if (direct) return direct;

  if (maxDepth <= 0) return null;

  for (const value of Object.values(record)) {
    if (!value || typeof value !== "object") continue;
    const nested = stringFieldFromMetadataDeep(value, keys, maxDepth - 1);
    if (nested) return nested;
  }

  return null;
}

/** Writer notes box shown on revision versions in Fleet (e.g. v2 after a rejection). */
const WRITER_NOTES_METADATA_KEYS = [
  "writer_notes",
  "writers_notes",
  "writerNotes",
  "writer's_notes",
  "writersNotes",
  "resubmission_notes",
] as const;

const WRITER_COMMENT_FOR_NEXT_QA_METADATA_KEYS = [
  "comment_for_qa",
  "comment_for_reviewer",
  "comment_for_next_qa",
  "comment_to_qa",
  "comment_to_reviewer",
  "qa_comment",
  "reviewer_comment",
  "submission_comment",
  "revision_comment",
  "resubmit_comment",
  "writer_comment",
  "expert_comment",
  "notes_for_qa",
  "note_for_qa",
  "response_to_feedback",
  "submission_notes",
  "revision_notes",
  "qa_notes",
  "resubmission_comment",
] as const;

/** Writer notes box shown on revision versions in Fleet (e.g. v2 after a rejection). */
export function writerNotesFromVersionMetadata(metadata: unknown): string | null {
  return stringFieldFromMetadataDeep(metadata, WRITER_NOTES_METADATA_KEYS);
}

/** Optional note the task writer leaves when submitting the next version for QA. */
export function writerCommentForNextQaFromVersionMetadata(
  metadata: unknown,
): string | null {
  return stringFieldFromMetadataDeep(
    metadata,
    WRITER_COMMENT_FOR_NEXT_QA_METADATA_KEYS,
  );
}

/** Writer notes when present; otherwise other QA-facing revision comments. */
export function revisionWriterNotesFromVersionMetadata(
  metadata: unknown,
): string | null {
  return (
    writerNotesFromVersionMetadata(metadata) ??
    writerCommentForNextQaFromVersionMetadata(metadata)
  );
}

/** Writer's notes from a revision version row (Fleet stores these in resubmission_notes). */
export function revisionWriterNotesFromVersion(
  version: Pick<FleetTaskVersionItem, "resubmissionNotes" | "metadata"> | null,
): string | null {
  if (!version) return null;
  const fromColumn = version.resubmissionNotes?.trim();
  if (fromColumn) return fromColumn;
  return revisionWriterNotesFromVersionMetadata(version.metadata);
}

export function nextVersionAfterTimelineIndex(
  timeline: FleetRecentTaskTimelineEntry[],
  startIndex: number,
): FleetTaskVersionItem | null {
  for (let i = startIndex + 1; i < timeline.length; i++) {
    const entry = timeline[i];
    if (entry?.kind === "version") return entry;
  }
  return null;
}
