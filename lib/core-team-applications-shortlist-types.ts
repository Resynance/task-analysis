/** Client-safe types for the core team application shortlist. */

export type CoreTeamShortlistDimensionKey =
  | "d1Exp"
  | "d2Mentor"
  | "d3Scenario"
  | "d4Stress"
  | "d5Detail"
  | "d6Adapt"
  | "d7Group"
  | "d8Fit";

export const CORE_TEAM_SHORTLIST_DIMENSION_ORDER: readonly CoreTeamShortlistDimensionKey[] =
  [
    "d1Exp",
    "d2Mentor",
    "d3Scenario",
    "d4Stress",
    "d5Detail",
    "d6Adapt",
    "d7Group",
    "d8Fit",
  ];

export const CORE_TEAM_SHORTLIST_DIMENSION_LABELS: Record<
  CoreTeamShortlistDimensionKey,
  string
> = {
  d1Exp: "D1 Experience",
  d2Mentor: "D2 Mentoring",
  d3Scenario: "D3 Scenario",
  d4Stress: "D4 Stress",
  d5Detail: "D5 Detail",
  d6Adapt: "D6 Adaptability",
  d7Group: "D7 Group",
  d8Fit: "D8 Fit",
};

export type CoreTeamShortlistDimensionScores = Record<
  CoreTeamShortlistDimensionKey,
  number | null
>;

export type CoreTeamShortlistEntry = {
  email: string;
  name: string;
  rank: number | null;
  total: number | null;
  tier: string | null;
  dimensions: CoreTeamShortlistDimensionScores;
  notes: string | null;
};

export type CoreTeamShortlistImportResult = {
  entryCount: number;
  entriesSaved: number;
  applicantsAdded: number;
  applicantsAlreadyListed: number;
  unmatchedEmails: string[];
  entriesFilePath: string;
  sourceCsvPath: string;
};

export type CoreTeamApplicationsShortlistStatus = {
  entriesFilePath: string;
  entriesFileExists: boolean;
  entryCount: number;
  updatedAtIso: string | null;
  defaultCsvPath: string;
  defaultCsvExists: boolean;
};
