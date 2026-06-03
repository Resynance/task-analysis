import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export type SeniorReviewFlagsFleetConfig = {
  dashboardOrigin: string;
  teamIds: string[];
  extractedFrom?: string;
  extractedAtIso?: string;
};

const CONFIG_RELATIVE = "projects/senior-review-flags/fleet-api-config.json";

const DEFAULT_TEAM_IDS = [
  "342d697a-d45b-4330-bcc6-7fc81316d530",
  "52010327-a7ce-4e96-90a4-df5fcb8ceb61",
  "423320d7-379a-40f5-add2-fb9263abe0a9",
  "df18659d-b42b-415c-a377-ae52b360f1a0",
  "7a8bb3df-b63c-4d87-98d8-105a94350324",
  "3e5ab2a0-2ff8-4f54-ac9c-300e31eeee75",
  "18a9c2c7-f004-410f-a8be-09964a240243",
  "8a9f87bd-6392-42a3-aa94-921b9c181a94",
  "d148bdea-e60a-4ca3-b414-380f7b0b5949",
  "7026e352-8f1d-4080-98c4-a239793c8f24",
];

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

function parseConfig(raw: string): SeniorReviewFlagsFleetConfig {
  const parsed = JSON.parse(raw) as Partial<SeniorReviewFlagsFleetConfig>;
  const teamIds = Array.isArray(parsed.teamIds)
    ? parsed.teamIds.filter((id): id is string => typeof id === "string" && !!id.trim())
    : DEFAULT_TEAM_IDS;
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
      teamIds: DEFAULT_TEAM_IDS,
    };
  }
  return parseConfig(readFileSync(file, "utf8"));
}
