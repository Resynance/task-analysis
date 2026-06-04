import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  getOffboardingReviewUserStatusesAbsolutePath,
  type OffboardingReviewRoster,
} from "@/lib/offboarding-review-roster";
import {
  isOffboardingReviewWorkflowStatus,
  nextOffboardingUserStatusRecord,
  type OffboardingReviewUserStatusRecord,
  type OffboardingReviewWorkflowStatus,
} from "@/lib/offboarding-review-workflow-status";

type OffboardingReviewUserStatusesFile = {
  updatedAtIso: string;
  byUserKey: Record<string, OffboardingReviewUserStatusRecord | OffboardingReviewWorkflowStatus>;
};

function parseStatusRecord(value: unknown): OffboardingReviewUserStatusRecord | null {
  if (typeof value === "string" && isOffboardingReviewWorkflowStatus(value)) {
    return {
      status: value,
      monitoringStartedAtIso: null,
      recheckAtIso: null,
    };
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const status = record.status;
  if (typeof status !== "string" || !isOffboardingReviewWorkflowStatus(status)) {
    return null;
  }
  const monitoringStartedAtIso =
    typeof record.monitoringStartedAtIso === "string" &&
    record.monitoringStartedAtIso.trim()
      ? record.monitoringStartedAtIso.trim()
      : null;
  const recheckAtIso =
    typeof record.recheckAtIso === "string" && record.recheckAtIso.trim()
      ? record.recheckAtIso.trim()
      : null;
  return { status, monitoringStartedAtIso, recheckAtIso };
}

function readUserStatusesFile(roster: OffboardingReviewRoster): {
  updatedAtIso: string;
  byUserKey: Record<string, OffboardingReviewUserStatusRecord>;
} {
  const file = getOffboardingReviewUserStatusesAbsolutePath(roster);
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<
      OffboardingReviewUserStatusesFile
    >;
    const byUserKey: Record<string, OffboardingReviewUserStatusRecord> = {};
    if (parsed.byUserKey && typeof parsed.byUserKey === "object") {
      for (const [key, value] of Object.entries(parsed.byUserKey)) {
        const record = parseStatusRecord(value);
        if (record) byUserKey[key] = record;
      }
    }
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      byUserKey,
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
}

export function loadOffboardingReviewUserStatuses(
  roster: OffboardingReviewRoster = "task_writers",
): Record<string, OffboardingReviewUserStatusRecord> {
  return readUserStatusesFile(roster).byUserKey;
}

export function offboardingUserStatusStorageKey(input: {
  userId: string | null;
  csvEmail: string | null;
  rowId: string;
}): string {
  if (input.userId?.trim()) return `id:${input.userId.trim().toLowerCase()}`;
  if (input.csvEmail?.trim()) return `email:${input.csvEmail.trim().toLowerCase()}`;
  return `row:${input.rowId}`;
}

export async function upsertOffboardingReviewUserStatus(input: {
  roster?: OffboardingReviewRoster;
  userId: string | null;
  csvEmail: string | null;
  rowId: string;
  status: OffboardingReviewWorkflowStatus;
}): Promise<{ userKey: string; record: OffboardingReviewUserStatusRecord }> {
  const roster = input.roster ?? "task_writers";
  const userKey = offboardingUserStatusStorageKey(input);
  const file = readUserStatusesFile(roster);
  const previous = file.byUserKey[userKey] ?? null;
  const record = nextOffboardingUserStatusRecord(previous, input.status);
  file.byUserKey[userKey] = record;
  file.updatedAtIso = new Date().toISOString();
  const outPath = getOffboardingReviewUserStatusesAbsolutePath(roster);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
  return { userKey, record };
}
