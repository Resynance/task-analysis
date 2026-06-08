import { getGoogleSheetsAccessToken } from "@/lib/google-service-account-auth";

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function sheetValuesToCsv(values: string[][]): string {
  if (values.length === 0) return "";
  const lines = values.map((row) =>
    row.map((cell) => escapeCsvCell(String(cell ?? ""))).join(","),
  );
  return `${lines.join("\n")}\n`;
}

export async function fetchGoogleSheetValuesAsCsv(input: {
  spreadsheetId: string;
  range: string;
  accessToken?: string;
}): Promise<string> {
  const spreadsheetId = input.spreadsheetId.trim();
  const range = input.range.trim();
  if (!spreadsheetId || !range) {
    throw new Error("Spreadsheet id and range are required.");
  }

  const accessToken = input.accessToken ?? (await getGoogleSheetsAccessToken());
  const url = new URL(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
  );
  url.searchParams.set("majorDimension", "ROWS");

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!response.ok) {
    const detail = await response.text();
    if (response.status === 403) {
      throw new Error(
        `Google Sheets API denied access (403). Share the spreadsheet with the service account email as Viewer. ${detail.slice(0, 200)}`,
      );
    }
    throw new Error(
      `Google Sheets API request failed (${response.status} ${response.statusText}). ${detail.slice(0, 200)}`,
    );
  }

  const parsed = (await response.json()) as { values?: string[][] };
  const values = Array.isArray(parsed.values) ? parsed.values : [];
  if (values.length === 0) {
    throw new Error("Google Sheets API returned no rows for the configured range.");
  }
  return sheetValuesToCsv(values);
}
