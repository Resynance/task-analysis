import "server-only";

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { offboardingSnapshotKey } from "@/lib/offboarding-review";
import {
  buildOffboardingSimilarityPdfInput,
  type OffboardingSimilarityPdfInput,
} from "@/lib/offboarding-review-similarity-pdf";

const SIMILARITY_REPORTS_RELATIVE_DEFAULT =
  "projects/offboarding-review/similarity-reports.json";

type SimilarityReportsFile = {
  updatedAtIso: string;
  byUserKey: Record<string, OffboardingSimilarityPdfInput>;
};

function getSimilarityReportsAbsolutePath(): string {
  const configured = (
    process.env.TASK_ANALYSIS_OFFBOARDING_SIMILARITY_REPORTS ?? ""
  ).trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(
    process.cwd(),
    ...SIMILARITY_REPORTS_RELATIVE_DEFAULT.split("/"),
  );
}

function readSimilarityReportsFile(): SimilarityReportsFile {
  const file = getSimilarityReportsAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<SimilarityReportsFile>;
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      byUserKey:
        parsed.byUserKey && typeof parsed.byUserKey === "object" ? parsed.byUserKey : {},
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
}

async function writeSimilarityReportsFile(content: SimilarityReportsFile): Promise<void> {
  const file = getSimilarityReportsAbsolutePath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(content, null, 2)}\n`, "utf8");
}

export async function saveOffboardingSimilarityPdfReport(
  input: { userId: string; email: string | null; displayName?: string | null },
  report: OffboardingSimilarityPdfInput,
): Promise<void> {
  const key = offboardingSnapshotKey(input.userId, input.email);
  if (!key) return;
  const file = readSimilarityReportsFile();
  file.byUserKey[key] = report;
  file.updatedAtIso = new Date().toISOString();
  await writeSimilarityReportsFile(file);
}

export function loadOffboardingSimilarityPdfReport(input: {
  userId: string;
  email: string | null;
}): OffboardingSimilarityPdfInput | null {
  const key = offboardingSnapshotKey(input.userId, input.email);
  if (!key) return null;
  return readSimilarityReportsFile().byUserKey[key] ?? null;
}

export { buildOffboardingSimilarityPdfInput };
