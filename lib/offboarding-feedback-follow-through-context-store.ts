import "server-only";

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { offboardingSnapshotKey } from "@/lib/offboarding-review";
import type { OffboardingFeedbackFollowThroughReportContext } from "@/lib/offboarding-feedback-follow-through-report-context";

const CONTEXT_REPORTS_RELATIVE_DEFAULT =
  "projects/offboarding-review/feedback-follow-through-context.json";

type FeedbackFollowThroughContextFile = {
  updatedAtIso: string;
  byUserKey: Record<string, OffboardingFeedbackFollowThroughReportContext>;
};

function getContextReportsAbsolutePath(): string {
  const configured = (
    process.env.TASK_ANALYSIS_OFFBOARDING_FEEDBACK_FOLLOW_THROUGH_CONTEXT ?? ""
  ).trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...CONTEXT_REPORTS_RELATIVE_DEFAULT.split("/"));
}

function readContextReportsFile(): FeedbackFollowThroughContextFile {
  const file = getContextReportsAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<FeedbackFollowThroughContextFile>;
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

async function writeContextReportsFile(
  content: FeedbackFollowThroughContextFile,
): Promise<void> {
  const file = getContextReportsAbsolutePath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(content, null, 2)}\n`, "utf8");
}

export async function saveOffboardingFeedbackFollowThroughReportContext(
  input: { userId: string; email: string | null },
  context: OffboardingFeedbackFollowThroughReportContext,
): Promise<void> {
  const key = offboardingSnapshotKey(input.userId, input.email);
  if (!key) return;
  const file = readContextReportsFile();
  file.byUserKey[key] = context;
  file.updatedAtIso = new Date().toISOString();
  await writeContextReportsFile(file);
}

export function loadOffboardingFeedbackFollowThroughReportContext(input: {
  userId: string;
  email: string | null;
}): OffboardingFeedbackFollowThroughReportContext | null {
  const key = offboardingSnapshotKey(input.userId, input.email);
  if (!key) return null;
  return readContextReportsFile().byUserKey[key] ?? null;
}
