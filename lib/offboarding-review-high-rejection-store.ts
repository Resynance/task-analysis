import "server-only";

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { offboardingSnapshotKey } from "@/lib/offboarding-review";
import type { OffboardingHighRejectionReport } from "@/lib/offboarding-review-high-rejection-types";

const REPORTS_RELATIVE_DEFAULT =
  "projects/offboarding-review/high-rejection-reports.json";

type ReportsFile = {
  updatedAtIso: string;
  byUserKey: Record<string, OffboardingHighRejectionReport>;
};

function getReportsAbsolutePath(): string {
  const configured = (
    process.env.TASK_ANALYSIS_OFFBOARDING_HIGH_REJECTION_REPORTS ?? ""
  ).trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...REPORTS_RELATIVE_DEFAULT.split("/"));
}

function readReportsFile(): ReportsFile {
  const file = getReportsAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<ReportsFile>;
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      byUserKey:
        parsed.byUserKey && typeof parsed.byUserKey === "object"
          ? parsed.byUserKey
          : {},
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
}

async function writeReportsFile(content: ReportsFile): Promise<void> {
  const file = getReportsAbsolutePath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(content, null, 2)}\n`, "utf8");
}

export async function saveOffboardingHighRejectionReport(
  input: { userId: string; email: string | null },
  report: OffboardingHighRejectionReport,
): Promise<void> {
  const key = offboardingSnapshotKey(input.userId, input.email);
  if (!key) return;
  const file = readReportsFile();
  file.byUserKey[key] = report;
  file.updatedAtIso = new Date().toISOString();
  await writeReportsFile(file);
}

export function loadOffboardingHighRejectionReport(input: {
  userId: string;
  email: string | null;
}): OffboardingHighRejectionReport | null {
  const key = offboardingSnapshotKey(input.userId, input.email);
  if (!key) return null;
  return readReportsFile().byUserKey[key] ?? null;
}
