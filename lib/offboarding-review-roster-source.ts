import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { extractGoogleSpreadsheetId } from "@/lib/google-spreadsheet-id";
import { isGoogleSheetsApiConfigured } from "@/lib/google-service-account-auth";
import { fetchGoogleSheetValuesAsCsv } from "@/lib/google-sheets-read";
import {
  getOffboardingReviewCsvAbsolutePath,
  type OffboardingReviewRoster,
} from "@/lib/offboarding-review-roster";
import type {
  OffboardingRosterSyncConfiguredSources,
  OffboardingRosterSyncSourceKind,
} from "@/lib/offboarding-review-roster-sync-shared";

function rosterEnvPrefix(roster: OffboardingReviewRoster): string {
  return roster === "qa_feedback" ? "QA_REVIEW" : "REVIEW";
}

export function getOffboardingReviewPublishedSheetUrl(
  roster: OffboardingReviewRoster = "task_writers",
): string | null {
  const prefix = rosterEnvPrefix(roster);
  const value = (
    process.env[`TASK_ANALYSIS_OFFBOARDING_${prefix}_SHEET_URL`] ?? ""
  ).trim();
  return value.length > 0 ? value : null;
}

export function getOffboardingReviewGoogleSheetId(
  roster: OffboardingReviewRoster = "task_writers",
): string | null {
  const prefix = rosterEnvPrefix(roster);
  const explicit = (
    process.env[`TASK_ANALYSIS_OFFBOARDING_${prefix}_GOOGLE_SHEET_ID`] ?? ""
  ).trim();
  if (explicit) {
    return extractGoogleSpreadsheetId(explicit) ?? explicit;
  }
  const sheetUrl = getOffboardingReviewPublishedSheetUrl(roster);
  if (sheetUrl) {
    return extractGoogleSpreadsheetId(sheetUrl);
  }
  return null;
}

export function getOffboardingReviewGoogleSheetRange(
  roster: OffboardingReviewRoster = "task_writers",
): string {
  const prefix = rosterEnvPrefix(roster);
  const configured = (
    process.env[`TASK_ANALYSIS_OFFBOARDING_${prefix}_GOOGLE_SHEET_RANGE`] ?? ""
  ).trim();
  return configured.length > 0 ? configured : "Sheet1";
}

export function describeOffboardingRosterSyncSources(
  roster: OffboardingReviewRoster = "task_writers",
): OffboardingRosterSyncConfiguredSources {
  const localCsvPath = getOffboardingReviewCsvAbsolutePath(roster);
  const publishedSheetUrl = getOffboardingReviewPublishedSheetUrl(roster);
  const googleSheetId = getOffboardingReviewGoogleSheetId(roster);
  const googleSheetsApiConfigured = isGoogleSheetsApiConfigured();

  let preferredSource: OffboardingRosterSyncSourceKind | null = null;
  if (googleSheetsApiConfigured && googleSheetId) {
    preferredSource = "google_sheets_api";
  } else if (publishedSheetUrl) {
    preferredSource = "published_sheet_url";
  } else if (googleSheetId) {
    preferredSource = "published_sheet_url";
  } else if (existsSync(localCsvPath)) {
    preferredSource = "local_csv";
  }

  return {
    localCsvPath,
    localCsvExists: existsSync(localCsvPath),
    publishedSheetUrl,
    googleSheetId,
    googleSheetsApiConfigured,
    preferredSource,
  };
}

export type OffboardingRosterSourceInput = {
  roster?: OffboardingReviewRoster;
  csvPath?: string;
  sheetUrl?: string;
  csvContent?: string;
  sourceKind?: OffboardingRosterSyncSourceKind;
};

export type OffboardingRosterSourceContent = {
  content: string;
  sourceKind: OffboardingRosterSyncSourceKind;
  sourceLabel: string;
};

function readLocalCsv(csvPath: string): OffboardingRosterSourceContent {
  if (!existsSync(csvPath)) {
    throw new Error(`CSV file not found: ${csvPath}`);
  }
  return {
    content: readFileSync(csvPath, "utf8"),
    sourceKind: "local_csv",
    sourceLabel: csvPath,
  };
}

function publishedSheetFetchError(status: number, statusText: string): Error {
  if (status === 401 || status === 403) {
    return new Error(
      `Failed to fetch sheet (${status} ${statusText}). The app fetches from the server, not your browser — Google login in Chrome does not apply. Use one of: (1) Google Sheets API — set GOOGLE_SERVICE_ACCOUNT_JSON, share the sheet with the service account email, set TASK_ANALYSIS_OFFBOARDING_REVIEW_GOOGLE_SHEET_ID; (2) File → Share → Publish to web → CSV and use that public URL; (3) Upload a CSV export in the dashboard.`,
    );
  }
  return new Error(`Failed to fetch published sheet (${status} ${statusText}).`);
}

/** Fetch a public published Google Sheet CSV URL (no OAuth). */
export async function fetchPublishedSheetCsv(url: string): Promise<string> {
  const trimmed = url.trim();
  if (!trimmed) {
    throw new Error("Published sheet URL is empty.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Published sheet URL is not a valid URL.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Published sheet URL must use http or https.");
  }

  const response = await fetch(trimmed, {
    headers: { Accept: "text/csv,text/plain,*/*" },
    redirect: "follow",
  });
  if (!response.ok) {
    throw publishedSheetFetchError(response.status, response.statusText);
  }
  const content = await response.text();
  if (!content.trim()) {
    throw new Error("Published sheet returned empty content.");
  }
  if (content.trimStart().startsWith("<!DOCTYPE") || content.includes("<html")) {
    throw new Error(
      "Published sheet URL returned HTML (login page), not CSV. Use Google Sheets API credentials or Publish to web → CSV.",
    );
  }
  return content;
}

async function fetchViaGoogleSheetsApi(
  roster: OffboardingReviewRoster,
  spreadsheetId: string,
): Promise<OffboardingRosterSourceContent> {
  const range = getOffboardingReviewGoogleSheetRange(roster);
  const content = await fetchGoogleSheetValuesAsCsv({ spreadsheetId, range });
  return {
    content,
    sourceKind: "google_sheets_api",
    sourceLabel: `Google Sheets API · ${spreadsheetId} · ${range}`,
  };
}

function buildPublishedCsvUrlFromSheetId(
  sheetId: string | null,
  roster: OffboardingReviewRoster,
): string | null {
  if (!sheetId) return null;
  const range = encodeURIComponent(getOffboardingReviewGoogleSheetRange(roster));
  return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${range}`;
}

export async function loadOffboardingRosterSourceContent(
  input: OffboardingRosterSourceInput = {},
): Promise<OffboardingRosterSourceContent> {
  const roster = input.roster ?? "task_writers";
  const configured = describeOffboardingRosterSyncSources(roster);
  const sourceKind = input.sourceKind ?? configured.preferredSource ?? "local_csv";

  if (input.csvContent?.trim()) {
    return {
      content: input.csvContent,
      sourceKind: "uploaded_csv",
      sourceLabel: "Uploaded CSV export",
    };
  }

  if (input.csvPath?.trim()) {
    const csvPath = path.isAbsolute(input.csvPath.trim())
      ? input.csvPath.trim()
      : path.join(process.cwd(), input.csvPath.trim());
    return {
      ...readLocalCsv(csvPath),
      sourceKind: "manual_csv",
    };
  }

  if (sourceKind === "google_sheets_api") {
    const spreadsheetId = configured.googleSheetId;
    if (!spreadsheetId) {
      throw new Error(
        "Google Sheet id is not configured. Set TASK_ANALYSIS_OFFBOARDING_REVIEW_GOOGLE_SHEET_ID or a SHEET_URL containing /spreadsheets/d/<id>/.",
      );
    }
    if (!configured.googleSheetsApiConfigured) {
      throw new Error(
        "Google Sheets API credentials are not configured. Set GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS.",
      );
    }
    return fetchViaGoogleSheetsApi(roster, spreadsheetId);
  }

  if (sourceKind === "published_sheet_url") {
    const spreadsheetId = configured.googleSheetId;

    if (configured.googleSheetsApiConfigured && spreadsheetId) {
      try {
        return await fetchViaGoogleSheetsApi(roster, spreadsheetId);
      } catch (apiError) {
        const message =
          apiError instanceof Error ? apiError.message : "Google Sheets API failed.";
        if (!configured.publishedSheetUrl) throw apiError;
        try {
          const content = await fetchPublishedSheetCsv(configured.publishedSheetUrl);
          return {
            content,
            sourceKind: "published_sheet_url",
            sourceLabel: configured.publishedSheetUrl,
          };
        } catch {
          throw new Error(`${message} Published URL fetch also failed.`);
        }
      }
    }

    const sheetUrl =
      input.sheetUrl?.trim() ??
      configured.publishedSheetUrl ??
      buildPublishedCsvUrlFromSheetId(spreadsheetId, roster);
    if (!sheetUrl) {
      throw new Error(
        "No published sheet URL configured. Set TASK_ANALYSIS_OFFBOARDING_REVIEW_SHEET_URL, GOOGLE_SHEET_ID, or pass --csv.",
      );
    }

    try {
      const content = await fetchPublishedSheetCsv(sheetUrl);
      return {
        content,
        sourceKind: "published_sheet_url",
        sourceLabel: sheetUrl,
      };
    } catch (fetchError) {
      if (
        configured.googleSheetsApiConfigured &&
        spreadsheetId &&
        fetchError instanceof Error &&
        (fetchError.message.includes("401") ||
          fetchError.message.includes("403") ||
          fetchError.message.includes("HTML"))
      ) {
        return fetchViaGoogleSheetsApi(roster, spreadsheetId);
      }
      throw fetchError;
    }
  }

  return readLocalCsv(configured.localCsvPath);
}
