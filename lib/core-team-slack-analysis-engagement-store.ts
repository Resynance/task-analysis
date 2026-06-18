import "server-only";

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-shared";

const RELATIVE_DEFAULT =
  "projects/core-team-applications/slack-analysis-engagement.json";

type SlackAnalysisEngagementFile = {
  updatedAtIso: string;
  bySlackUserId: Record<string, CoreTeamApplicantSlackEngagementAnalysis>;
};

function getSlackAnalysisEngagementAbsolutePath(): string {
  const configured = (
    process.env.TASK_ANALYSIS_CORE_TEAM_SLACK_ANALYSIS_ENGAGEMENT_JSON ?? ""
  ).trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...RELATIVE_DEFAULT.split("/"));
}

function readSlackAnalysisEngagementFile(): SlackAnalysisEngagementFile {
  const file = getSlackAnalysisEngagementAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), bySlackUserId: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<SlackAnalysisEngagementFile>;
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      bySlackUserId:
        parsed.bySlackUserId && typeof parsed.bySlackUserId === "object"
          ? parsed.bySlackUserId
          : {},
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), bySlackUserId: {} };
  }
}

function normalizeSlackUserId(slackUserId: string): string {
  return slackUserId.trim().toUpperCase();
}

export function loadCoreTeamSlackAnalysisEngagementMap(): Map<
  string,
  CoreTeamApplicantSlackEngagementAnalysis
> {
  const file = readSlackAnalysisEngagementFile();
  const map = new Map<string, CoreTeamApplicantSlackEngagementAnalysis>();
  for (const [key, analysis] of Object.entries(file.bySlackUserId)) {
    const id = normalizeSlackUserId(key);
    if (id) map.set(id, analysis);
  }
  return map;
}

export function loadCoreTeamSlackAnalysisEngagementAnalysis(
  slackUserId: string,
): CoreTeamApplicantSlackEngagementAnalysis | null {
  const id = normalizeSlackUserId(slackUserId);
  if (!id) return null;
  return loadCoreTeamSlackAnalysisEngagementMap().get(id) ?? null;
}

export async function saveCoreTeamSlackAnalysisEngagementAnalysis(
  slackUserId: string,
  analysis: CoreTeamApplicantSlackEngagementAnalysis,
): Promise<void> {
  const id = normalizeSlackUserId(slackUserId);
  if (!id) return;

  const file = readSlackAnalysisEngagementFile();
  file.bySlackUserId[id] = analysis;
  const outPath = getSlackAnalysisEngagementAbsolutePath();
  file.updatedAtIso = new Date().toISOString();
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
}
