import "server-only";

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { offboardingSnapshotKey } from "@/lib/offboarding-review";
import type { RecentTaskFeedbackAnalysisResponse } from "@/lib/offboarding-recent-tasks-feedback-analysis-types";

const FEEDBACK_ANALYSIS_REPORTS_RELATIVE_DEFAULT =
  "projects/offboarding-review/recent-tasks-feedback-analysis.json";

type FeedbackAnalysisReportsFile = {
  updatedAtIso: string;
  byUserKey: Record<string, RecentTaskFeedbackAnalysisResponse>;
};

function getFeedbackAnalysisReportsAbsolutePath(): string {
  const configured = (
    process.env.TASK_ANALYSIS_OFFBOARDING_RECENT_TASKS_FEEDBACK_ANALYSIS ?? ""
  ).trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(
    process.cwd(),
    ...FEEDBACK_ANALYSIS_REPORTS_RELATIVE_DEFAULT.split("/"),
  );
}

function readFeedbackAnalysisReportsFile(): FeedbackAnalysisReportsFile {
  const file = getFeedbackAnalysisReportsAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<FeedbackAnalysisReportsFile>;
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

async function writeFeedbackAnalysisReportsFile(
  content: FeedbackAnalysisReportsFile,
): Promise<void> {
  const file = getFeedbackAnalysisReportsAbsolutePath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(content, null, 2)}\n`, "utf8");
}

export async function saveOffboardingRecentTasksFeedbackAnalysis(
  input: { userId: string; email: string | null },
  report: RecentTaskFeedbackAnalysisResponse,
): Promise<void> {
  const key = offboardingSnapshotKey(input.userId, input.email);
  if (!key) return;
  const file = readFeedbackAnalysisReportsFile();
  file.byUserKey[key] = report;
  file.updatedAtIso = new Date().toISOString();
  await writeFeedbackAnalysisReportsFile(file);
}

export function loadOffboardingRecentTasksFeedbackAnalysis(input: {
  userId: string;
  email: string | null;
}): RecentTaskFeedbackAnalysisResponse | null {
  const key = offboardingSnapshotKey(input.userId, input.email);
  if (!key) return null;
  return readFeedbackAnalysisReportsFile().byUserKey[key] ?? null;
}
