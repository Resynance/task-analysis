import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export type SeniorReviewFlagsFleetConfig = {
  dashboardOrigin: string;
  teamIds: string[];
  extractedFrom?: string;
  extractedAtIso?: string;
};

const CONFIG_RELATIVE = "projects/senior-review-flags/fleet-api-config.json";
const TEAM_IDS_RELATIVE = "projects/senior-review-flags/team-ids.json";

function configAbsolutePath(): string {
  const configured = (
    process.env.TASK_ANALYSIS_SENIOR_REVIEW_FLAGS_CONFIG ?? ""
  ).trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...CONFIG_RELATIVE.split("/"));
}

function loadTeamIds(): string[] {
  const file = path.join(process.cwd(), ...TEAM_IDS_RELATIVE.split("/"));
  if (!existsSync(file)) return [];
  const parsed = JSON.parse(readFileSync(file, "utf8")) as { teamIds?: unknown };
  return Array.isArray(parsed.teamIds)
    ? parsed.teamIds.filter((id): id is string => typeof id === "string" && !!id.trim())
    : [];
}

function parseConfig(raw: string): SeniorReviewFlagsFleetConfig {
  const parsed = JSON.parse(raw) as Partial<SeniorReviewFlagsFleetConfig>;
  const teamIds = Array.isArray(parsed.teamIds)
    ? parsed.teamIds.filter((id): id is string => typeof id === "string" && !!id.trim())
    : loadTeamIds();
  return {
    dashboardOrigin:
      parsed.dashboardOrigin?.trim().replace(/\/$/, "") || "https://fleetai.com",
    teamIds,
    extractedFrom: parsed.extractedFrom,
    extractedAtIso: parsed.extractedAtIso,
  };
}

export function loadSeniorReviewFlagsFleetConfig(): SeniorReviewFlagsFleetConfig {
  const file = configAbsolutePath();
  if (!existsSync(file)) {
    return {
      dashboardOrigin: "https://fleetai.com",
      teamIds: loadTeamIds(),
    };
  }
  return parseConfig(readFileSync(file, "utf8"));
}
