import { DISCARDED_TASK_HIGH_REVISION_THRESHOLD } from "@/lib/discarded-task-writers-types";
import type { PromptLibraryMetaRow } from "@/lib/prompt-library-page";

export { DISCARDED_TASK_HIGH_REVISION_THRESHOLD };

function readExtraRecord(extra: unknown): Record<string, unknown> | null {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return null;
  return extra as Record<string, unknown>;
}

function versionNoFromExtra(extra: unknown): number | null {
  const record = readExtraRecord(extra);
  const direct = record?.version_no;
  if (typeof direct === "number" && Number.isFinite(direct)) return direct;

  const etv = record?.eval_task_versions;
  if (!etv || typeof etv !== "object" || Array.isArray(etv)) return null;
  const versionNo = (etv as Record<string, unknown>).version_no;
  return typeof versionNo === "number" && Number.isFinite(versionNo)
    ? versionNo
    : null;
}

export function fleetTaskIdFromPromptMeta(row: PromptLibraryMetaRow): string | null {
  const fromSourceId = row.sourceId?.trim();
  if (fromSourceId) return fromSourceId;

  const record = readExtraRecord(row.extra);
  const fromExtraId = record?.id;
  return typeof fromExtraId === "string" && fromExtraId.trim()
    ? fromExtraId.trim()
    : null;
}

export function revisionCountFromPromptMeta(row: PromptLibraryMetaRow): number | null {
  if (row.versionNo != null && Number.isFinite(row.versionNo)) {
    return row.versionNo;
  }
  return versionNoFromExtra(row.extra);
}

export function isHighRevisionCount(revisionCount: number | null): boolean {
  return (
    revisionCount != null && revisionCount > DISCARDED_TASK_HIGH_REVISION_THRESHOLD
  );
}
