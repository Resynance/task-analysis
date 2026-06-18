import "server-only";

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-shared";

const RELATIVE_DEFAULT =
  "projects/core-team-applications/slack-engagement-analysis.json";

type SlackEngagementFile = {
  updatedAtIso: string;
  byUserId: Record<string, CoreTeamApplicantSlackEngagementAnalysis>;
};

function getSlackEngagementAbsolutePath(): string {
  const configured = (
    process.env.TASK_ANALYSIS_CORE_TEAM_SLACK_ENGAGEMENT_JSON ?? ""
  ).trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...RELATIVE_DEFAULT.split("/"));
}

function readSlackEngagementFile(): SlackEngagementFile {
  const file = getSlackEngagementAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), byUserId: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<SlackEngagementFile>;
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      byUserId:
        parsed.byUserId && typeof parsed.byUserId === "object"
          ? parsed.byUserId
          : {},
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), byUserId: {} };
  }
}

export function loadCoreTeamApplicantSlackEngagementAnalysis(
  userId: string,
): CoreTeamApplicantSlackEngagementAnalysis | null {
  const normalized = userId.trim().toLowerCase();
  if (!normalized) return null;
  const file = readSlackEngagementFile();
  const entry = Object.entries(file.byUserId).find(
    ([key]) => key.trim().toLowerCase() === normalized,
  );
  return entry?.[1] ?? null;
}

export async function saveCoreTeamApplicantSlackEngagementAnalysis(
  userId: string,
  analysis: CoreTeamApplicantSlackEngagementAnalysis,
): Promise<void> {
  const normalized = userId.trim();
  if (!normalized) return;

  const file = readSlackEngagementFile();
  file.byUserId[normalized] = analysis;
  const outPath = getSlackEngagementAbsolutePath();
  file.updatedAtIso = new Date().toISOString();
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
}
