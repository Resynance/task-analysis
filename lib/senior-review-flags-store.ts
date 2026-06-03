import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { normalizeSeniorReviewFlagsSnapshot } from "@/lib/senior-review-flags-shared";
import type { SeniorReviewFlagsSnapshot } from "@/lib/senior-review-flags-types";

const RELATIVE_SNAPSHOT = "projects/senior-review-flags/snapshot.json";

function snapshotAbsolutePath(): string {
  const configured = (
    process.env.TASK_ANALYSIS_SENIOR_REVIEW_FLAGS_SNAPSHOT ?? ""
  ).trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...RELATIVE_SNAPSHOT.split("/"));
}

export function seniorReviewFlagsSnapshotPath(): string {
  return snapshotAbsolutePath();
}

export function loadSeniorReviewFlagsSnapshot(): SeniorReviewFlagsSnapshot | null {
  const file = snapshotAbsolutePath();
  if (!existsSync(file)) return null;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return normalizeSeniorReviewFlagsSnapshot(raw);
  } catch {
    return null;
  }
}

export function saveSeniorReviewFlagsSnapshotRaw(raw: unknown): string {
  const file = snapshotAbsolutePath();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(raw, null, 2)}\n`, "utf8");
  return file;
}

export function saveSeniorReviewFlagsSnapshot(
  snapshot: SeniorReviewFlagsSnapshot,
): string {
  return saveSeniorReviewFlagsSnapshotRaw(snapshot);
}
